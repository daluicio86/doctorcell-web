import React from "react";
import { MessageCircle } from "lucide-react";
import ButtonLink from "./ButtonLink.jsx";
import { whatsappUrl } from "../utils/whatsapp.js";
import { seasonalTheme } from "../data/seasonalTheme.js";

export default function FinalCta() {
  return (
    <section className="final-cta">
      <p className="eyebrow">{seasonalTheme.enabled ? "ESTA NAVIDAD, SIGUE CONECTADO" : "TUS PLANES SIGUEN"}</p>
      <h2>{seasonalTheme.enabled ? <>Que nada te desconecte.<br /><em>Empecemos por tu celular.</em></> : <>Vuelve a lo tuyo.<br /><em>Empecemos por tu celular.</em></>}</h2>
      <p>{seasonalTheme.enabled ? "Cuéntanos qué falla y te ayudamos a revisar tu equipo para que sigas cerca de tus planes esta Navidad." : "Envíanos el modelo y cuéntanos qué falla. Te orientamos por WhatsApp y coordinamos la revisión en la sucursal que prefieras."}</p>
      <ButtonLink href={whatsappUrl("Hola DoctorCell Quito, quiero volver a usar mi celular sin esta falla. Mi modelo es: . Lo que ocurre es: . ¿Me ayudan a cotizar una revisión?")} icon={MessageCircle} target="_blank" rel="noopener noreferrer" data-analytics-placement="final_cta">
        Hablar de mi celular
      </ButtonLink>
    </section>
  );
}
