import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import net from "node:net";
import { join, resolve } from "node:path";

const apiPort = Number(process.env.API_SERVER_PORT || 4174);
const vitePort = Number(process.env.VITE_PORT || 5173);
const dataDir = await mkdtemp(join(tmpdir(), "doctorcell-dev-"));
const externalServices = [
  "LEADS_WEBHOOK_URL",
  "FOLLOWUP_WEBHOOK_URL",
  "ZENTRA_STATUS_URL",
  "ZENTRA_STATUS_VERIFY_CONTACT",
  "ZENTRA_API_TOKEN",
  "LEADS_ADMIN_TOKEN"
];
const apiEnv = {
  ...process.env,
  HOST: "127.0.0.1",
  PORT: String(apiPort),
  LEADS_FILE: join(dataDir, "leads.ndjson"),
  FOLLOWUPS_FILE: join(dataDir, "followups.ndjson"),
  LEAD_EVENTS_FILE: join(dataDir, "events.ndjson")
};
externalServices.forEach((key) => delete apiEnv[key]);

const children = [];
let stopping = false;

function launch(script, args, env = process.env) {
  const child = spawn(process.execPath, [script, ...args], { stdio: "inherit", env });
  children.push(child);
  child.on("error", (error) => {
    console.error(`No se pudo iniciar ${script}:`, error.message);
    void shutdown(1);
  });
  child.on("exit", (code) => {
    if (!stopping) void shutdown(code ?? 1);
  });
  return child;
}

function wait(milliseconds) {
  return new Promise((resolveWait) => setTimeout(resolveWait, milliseconds));
}

async function htmlFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  return (await Promise.all(entries.map((entry) => entry.isDirectory()
    ? htmlFiles(join(directory, entry.name))
    : entry.name.endsWith(".html") ? [join(directory, entry.name)] : []))).flat();
}

async function waitForApi(child) {
  for (let attempt = 0; attempt < 50 && !stopping; attempt += 1) {
    if (child.exitCode !== null) throw new Error("El servicio local de API se cerró al iniciar.");
    const ready = await new Promise((resolveReady) => {
      const socket = net.createConnection({ host: "127.0.0.1", port: apiPort });
      socket.setTimeout(200);
      socket.once("connect", () => { socket.destroy(); resolveReady(true); });
      socket.once("timeout", () => { socket.destroy(); resolveReady(false); });
      socket.once("error", () => resolveReady(false));
    });
    if (ready) {
      await wait(100);
      if (child.exitCode !== null) throw new Error("El puerto del API local ya estaba ocupado.");
      return;
    }
    await wait(100);
  }
  throw new Error("El servicio local de API no respondió dentro del tiempo esperado.");
}

async function verifyRuntime(vite) {
  const base = `http://127.0.0.1:${vitePort}`;
  const apiBase = `http://127.0.0.1:${apiPort}`;
  const apiCheck = await fetch(`${apiBase}/api/repair-status/availability`, { signal: AbortSignal.timeout(5000) });
  if (!apiCheck.ok) throw new Error(`El API local respondió HTTP ${apiCheck.status}.`);
  let home;
  let lastResponse = "sin respuesta HTTP";
  for (let attempt = 0; attempt < 50 && !stopping; attempt += 1) {
    if (vite.exitCode !== null) throw new Error("Vite se cerró al iniciar.");
    try {
      home = await fetch(base, { signal: AbortSignal.timeout(1000) });
      if (home.ok) break;
      lastResponse = `HTTP ${home.status}`;
    } catch (error) {
      lastResponse = `${error.name}: ${error.message}`;
      await wait(100);
    }
  }
  if (!home?.ok) throw new Error(`La página principal no respondió en el entorno local (${lastResponse}).`);

  const routes = new Set(["/"]);
  for (const file of await htmlFiles(resolve("dist"))) {
    const html = await readFile(file, "utf8");
    for (const match of html.matchAll(/<link rel="canonical" href="([^"]+)"/g)) {
      routes.add(new URL(match[1]).pathname);
    }
  }
  const pageResults = await Promise.all([...routes].map(async (route) => {
    const response = await fetch(new URL(route, base), { signal: AbortSignal.timeout(5000) });
    if (!response.ok) throw new Error(`${route} respondió ${response.status}.`);
    return route;
  }));

  const methodCheck = await fetch(`${base}/api/leads`, { signal: AbortSignal.timeout(5000) });
  const methodBody = await methodCheck.json();
  if (methodCheck.status !== 405 || !methodBody.error) throw new Error("GET /api/leads no devolvió un 405 JSON.");

  const availability = await fetch(`${base}/api/repair-status/availability`, { signal: AbortSignal.timeout(5000) });
  const availabilityBody = await availability.json();
  if (!availability.ok || availabilityBody.available !== false) throw new Error("La ruta de disponibilidad de seguimiento no respondió correctamente.");

  const payload = {
    sessionId: `qa-${randomUUID()}`,
    name: "Consulta QA sintética",
    contact: "0991234567",
    problem: "Pantalla",
    consent: true,
    source: "quote-finder-web"
  };
  const saveResponse = await fetch(`${base}/api/leads`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(5000)
  });
  const saved = await saveResponse.json();
  const retryResponse = await fetch(`${base}/api/leads`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(5000)
  });
  const retried = await retryResponse.json();
  if (saveResponse.status !== 201 || saved.ok !== true || !saved.caseId
      || retryResponse.status !== 200 || retried.duplicate !== true || retried.caseId !== saved.caseId) {
    throw new Error("El registro sintético o su reintento idempotente falló.");
  }

  console.log(`Verificación local correcta: ${pageResults.length} rutas, API JSON, seguimiento, registro sintético y reintento idempotente.`);
}

async function shutdown(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) if (child.exitCode === null) child.kill("SIGTERM");
  await Promise.all(children.map(async (child) => {
    if (child.exitCode !== null) return;
    await Promise.race([
      new Promise((resolveExit) => child.once("exit", resolveExit)),
      wait(3000)
    ]);
  }));
  await rm(dataDir, { recursive: true, force: true });
  process.exitCode = code;
}

process.once("SIGINT", () => void shutdown(0));
process.once("SIGTERM", () => void shutdown(0));

try {
  const api = launch(resolve("server.mjs"), [], apiEnv);
  await waitForApi(api);
  if (stopping) throw new Error("El entorno local se detuvo durante el inicio.");

  console.log(`API local disponible en http://127.0.0.1:${apiPort}`);
  const vite = launch(resolve("node_modules/vite/bin/vite.js"), ["--host", "127.0.0.1", "--port", String(vitePort), "--strictPort"], {
    ...process.env,
    API_SERVER_PORT: String(apiPort)
  });
  if (process.argv.includes("--verify")) {
    await verifyRuntime(vite);
    await shutdown(0);
  }
} catch (error) {
  console.error("No se pudo iniciar el entorno local:", error.message);
  await shutdown(1);
}
