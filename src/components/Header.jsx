import { Clock3, Mail, MapPin, Menu, MessageCircle, Phone, Snowflake, X } from "lucide-react";
import React, { useRef, useState } from "react";
import { contactInfo, navItems } from "../data/siteData.js";
import { seasonalTheme } from "../data/seasonalTheme.js";
import Brand from "./Brand.jsx";
import { whatsappUrl } from "../utils/whatsapp.js";

const path = () => typeof window === "undefined" ? "/" : window.location.pathname.replace(/\/+$/, "") || "/";
const resolveHref = (href) => href.startsWith("#") && path() !== "/" ? `/${href}` : href;

export default function Header() {
  const [isOpen, setIsOpen] = useState(false);
  const menuButton = useRef(null);
  const closeMenu = () => setIsOpen(false);
  const currentPath = path();

  return (
    <>
    <a className="skip-link" href="#main-content">Saltar al contenido</a>
    <header className={`site-header${seasonalTheme.enabled ? " holiday-enabled" : ""}`} onKeyDown={(event) => {
      if (event.key === "Escape" && isOpen) { closeMenu(); menuButton.current?.focus(); }
    }}>
      <div className="header-topline">
        <div>
          <span className="branches-pulse"><MapPin size={14} /> 4 sucursales en Quito</span>
          {seasonalTheme.enabled && <span className="holiday-greeting"><Snowflake size={13} aria-hidden="true" /> {seasonalTheme.greeting}</span>}
          <a href={`tel:${contactInfo.phoneHref}`}><Phone size={14} /> {contactInfo.phoneDisplay}</a>
          <a href={`mailto:${contactInfo.email}`}><Mail size={14} /> {contactInfo.email}</a>
          <span><Clock3 size={14} /> {contactInfo.hours}</span>
        </div>
      </div>
      <div className="header-main">
        <Brand />
        <button
          className="menu-button"
          ref={menuButton}
          type="button"
          aria-label={isOpen ? "Cerrar menú" : "Abrir menú"}
          aria-expanded={isOpen}
          aria-controls="site-nav"
          onClick={() => setIsOpen((current) => !current)}
        >
          {isOpen ? <X size={22} /> : <Menu size={22} />}
        </button>
        <nav className={`site-nav ${isOpen ? "is-open" : ""}`} id="site-nav">
          {navItems.map((item) => {
            const isCurrent = item.href === currentPath;
            return <a key={item.href} href={resolveHref(item.href)} onClick={closeMenu} aria-current={isCurrent ? "page" : undefined}>
              {item.label}
            </a>;
          })}
          <a className="nav-cta" href={whatsappUrl("Hola DoctorCell Quito, quiero cotizar una reparación.")} target="_blank" rel="noopener noreferrer" data-analytics-placement="header" onClick={closeMenu}>
            <MessageCircle size={17} />
            <span>Cotiza por WhatsApp</span>
          </a>
        </nav>
      </div>
    </header>
      <nav className="mobile-dock" aria-label="Acciones principales">
        <a className="dock-whatsapp" href={whatsappUrl("Hola DoctorCell Quito, quiero cotizar una reparación.")} target="_blank" rel="noopener noreferrer" data-analytics-placement="mobile_dock"><MessageCircle size={21} /><span>Cotizar</span></a>
        <a className={currentPath.startsWith("/sucursales") ? "is-active" : ""} href="/sucursales"><MapPin size={21} /><span>Sucursales</span></a>
      </nav>
    </>
  );
}
