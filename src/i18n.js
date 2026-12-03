// Landing page languages (FEAT-ROL-030). The language follows the browser
// (navigator.languages), never the location. ?lang=de|fr|es|en forces one and is
// remembered for the visit. English is the source text and the key.
import { LOCALES } from "./locales.js";

function pick() {
  let q = null;
  try {
    q = new URLSearchParams(window.location.search).get("lang");
    if (q) sessionStorage.setItem("rol_lang", q.toLowerCase());
    else q = sessionStorage.getItem("rol_lang");
  } catch { /* private mode */ }
  if (q) { q = q.slice(0, 2).toLowerCase(); return LOCALES[q] ? q : "en"; }
  const list = navigator.languages?.length ? navigator.languages : [navigator.language || "en"];
  for (const tag of list) {
    const base = String(tag).slice(0, 2).toLowerCase();
    if (base === "en") return "en";
    if (LOCALES[base]) return base;
  }
  return "en";
}

export const lang = typeof window === "undefined" ? "en" : pick();
const dict = LOCALES[lang] || {};

export function t(key, ...args) {
  let s = dict[key] ?? key;
  args.forEach((a, i) => { s = s.replace(`{${i}}`, a); });
  return s;
}

// Title, description and <html lang> for the landing page only (the game screens stay English).
export function localizeDocument() {
  if (lang === "en") return;
  document.documentElement.lang = lang;
  document.title = t(document.title);
  for (const sel of ['meta[name="description"]', 'meta[property="og:title"]', 'meta[name="twitter:title"]']) {
    const m = document.querySelector(sel);
    if (m) m.setAttribute("content", t(m.getAttribute("content")));
  }
}
