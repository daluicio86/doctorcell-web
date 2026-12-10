import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, normalize, resolve, relative, isAbsolute } from "node:path";
import { readLeadInbox } from "./server/leadInbox.js";
import { createLead, readJsonBody } from "./server/leadService.js";
import { dispatchDueFollowups, recordLifecycleEvent } from "./server/followupService.js";
import { isRepairStatusAvailable, queryRepairStatus } from "./server/repairStatusService.js";
import { canonicalRedirect } from "./server/canonicalRedirect.js";

const PORT = Number(process.env.PORT || 4173);
const DIST = resolve(process.env.DOCTORCELL_STATIC_DIR || "dist");
const publicRoots = new Set(["assets", "images", "agendar", "conviene-reparar", "guias", "preguntas", "seguimiento", "sucursales", 'cotizar', 'precios', 'preguntas-frecuentes', 'sobre-nosotros', 'servicios', 'politica-privacidad', 'terminos-y-condiciones', 'garantia']);
const publicFiles = new Set(["index.html", "favicon.ico", "logo.jpg", "logo.png", "logo1.jpg", "robots.txt", "sitemap.xml"]);
const types = { ".css": "text/css", ".html": "text/html", ".ico": "image/x-icon", ".jpg": "image/jpeg", ".js": "text/javascript", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml", ".txt": "text/plain", ".webp": "image/webp", ".xml": "application/xml" };
const retiredPaths = new Set(["/lead-generation", "/lead-generation/", "/cursos", "/cursos/", "/curso", "/curso/", "/courses", "/courses/", "/terminos-rifa", "/terminos-rifa/"]);

function json(response, status, body) {
  response.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "private, no-store", "x-content-type-options": "nosniff" });
  response.end(JSON.stringify(body));
}

async function handleLead(request, response) {
  if (request.method !== "POST") return json(response, 405, { error: "Método no permitido." });
  try {
    const payload = await readJsonBody(request);
    const result = await createLead(payload, {
      ip: request.headers["x-forwarded-for"]?.split(",")[0] || request.socket.remoteAddress,
      userAgent: request.headers["user-agent"]
    });
    json(response, result.status, result.body);
  } catch (error) {
    json(response, error.message === "PAYLOAD_TOO_LARGE" ? 413 : 400, { error: "Solicitud inválida." });
  }
}

async function handleLeadEvent(request, response, caseId) {
  if (request.method !== "POST") return json(response, 405, { error: "Método no permitido." });
  const expected = process.env.LEADS_ADMIN_TOKEN;
  if (!expected || request.headers.authorization !== `Bearer ${expected}`) return json(response, 401, { error: "No autorizado." });
  try {
    const result = await recordLifecycleEvent(caseId, await readJsonBody(request));
    json(response, result.status, result.body);
  } catch { json(response, 400, { error: "Solicitud inválida." }); }
}

async function handleRepairStatus(request, response) {
  if (request.method !== 'POST') return json(response, 405, { error: 'Método no permitido.' });
  const key = request.socket.remoteAddress || 'unknown';
  const now = Date.now();
  for (const [ip, entry] of statusAttempts) if (now - entry.start > 60000) statusAttempts.delete(ip);
  const entry = statusAttempts.get(key) || { start: now, count: 0 };
  entry.count++; statusAttempts.set(key, entry);
  if (entry.count > 10) return json(response, 429, { error: 'Espera un minuto antes de intentar de nuevo.' });
  try {
    const { order, contact } = await readJsonBody(request);
    const result = await queryRepairStatus(order, { contact });
    return json(response, result.status, result.body);
  } catch { return json(response, 400, { error: 'Solicitud inválida.' }); }
}
const statusAttempts = new Map();

function handleRepairStatusAvailability(request, response) {
  if (request.method !== "GET") return json(response, 405, { error: "Método no permitido." });
  return json(response, 200, { available: isRepairStatusAvailable() });
}

async function serveStatic(request, response) {
  const requested = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
  const safePath = normalize(requested).replace(/^(\.\.[/\\])+/, "");
  let file = join(DIST, safePath === "/" ? "index.html" : safePath);
  const within = relative(DIST, file);
  if (within.startsWith("..") || isAbsolute(within)) return json(response, 403, { error: "Ruta no permitida." });
  const segments = within ? within.split(/[\\/]/) : ["index.html"];
  if (!(segments.length === 1 && publicFiles.has(segments[0])) && !publicRoots.has(segments[0])) return json(response, 404, { error: "Ruta no encontrada." });
  try {
    if ((await stat(file)).isDirectory()) file = join(file, "index.html");
  } catch {
    file = join(DIST, "index.html");
  }
  response.writeHead(200, { "content-type": `${types[extname(file)] || "application/octet-stream"}; charset=utf-8` });
  createReadStream(file).pipe(response);
}

createServer((request, response) => {
  const canonical = canonicalRedirect(request.headers.host, request.url);
  if (canonical) {
    response.writeHead(301, { location: canonical, "cache-control": "public, max-age=86400" });
    return void response.end();
  }
  const pathname = new URL(request.url, "http://localhost").pathname.toLowerCase();
  if (retiredPaths.has(pathname) || pathname === "/tienda" || pathname.startsWith("/tienda/")) {
    response.writeHead(301, { location: "/", "cache-control": "public, max-age=86400" });
    return void response.end();
  }
  if (pathname === "/api/admin/leads") {
    if (request.method !== "GET") return void json(response, 405, { error: "Método no permitido." });
    return void readLeadInbox(request.headers, new URL(request.url, "http://localhost").searchParams)
      .then((result) => json(response, result.status, result.body))
      .catch(() => json(response, 503, { error: "Bandeja no disponible." }));
  }
  const eventMatch = pathname.match(/^\/api\/leads\/([^/]+)\/events$/);
  if (eventMatch) return void handleLeadEvent(request, response, eventMatch[1]);
  if (pathname === "/api/repair-status/availability") return void handleRepairStatusAvailability(request, response);
  if (pathname === "/api/repair-status") return void handleRepairStatus(request, response);
  if (pathname === "/api/leads") return void handleLead(request, response);
  if (pathname.startsWith("/api/")) return void json(response, 404, { error: "Ruta no encontrada." });
  return void serveStatic(request, response).catch(() => json(response, 404, { error: "Ruta no encontrada." }));
}).listen(PORT, process.env.HOST || "0.0.0.0", () => console.log(`DoctorCell Quito listo en http://localhost:${PORT}`));

const followupTimer = setInterval(() => dispatchDueFollowups().catch((error) => console.error("Error en seguimientos:", error.message)), 60_000);
followupTimer.unref();
dispatchDueFollowups().catch((error) => console.error("Error en seguimientos:", error.message));
