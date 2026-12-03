// Site and game languages (FEAT-ROL-030 landing, FEAT-ROL-031 game screens).
// The language follows the browser (navigator.languages), never the location.
// ?lang=de|fr|es|es-ES|en forces one and is remembered for the visit. English is
// the source text and the key. Spanish browsers set to Spain get es-ES (only the
// keys that differ live there; everything else falls back to es).
//
// Only what's on screen is translated. Anything sent over the wire or compared
// in code (statuses, events, room codes, names) stays exactly as it was made.
import { LOCALES } from "./locales.js";
import { GAME_LOCALES } from "./locales.game.js";

function resolve(tag) {
  const s = String(tag || "").toLowerCase().replace("_", "-");
  const base = s.slice(0, 2);
  if (base === "en") return "en";
  if (base === "es") return /^es-es\b/.test(s) ? "es-ES" : "es";
  return LOCALES[base] ? base : null;
}

function pick() {
  let q = null;
  try {
    q = new URLSearchParams(window.location.search).get("lang");
    if (q) sessionStorage.setItem("rol_lang", q.toLowerCase());
    else q = sessionStorage.getItem("rol_lang");
  } catch { /* private mode */ }
  if (q) return resolve(q) || "en";
  const list = navigator.languages?.length ? navigator.languages : [navigator.language || "en"];
  for (const tag of list) {
    const l = resolve(tag);
    if (l) return l;
  }
  return "en";
}

export const lang = typeof window === "undefined" ? "en" : pick();
const base = lang === "es-ES" ? "es" : lang;
const dict = {
  ...(LOCALES[base] || {}), ...(GAME_LOCALES[base] || {}),
  ...(lang === "es-ES" ? { ...(LOCALES["es-ES"] || {}), ...(GAME_LOCALES["es-ES"] || {}) } : {}),
};

export function t(key, ...args) {
  let s = dict[key] ?? key;
  args.forEach((a, i) => { s = s.split(`{${i}}`).join(a); });
  return s;
}

// The one-time unlock, priced. `storePrice` is the Play listing's own string
// when the Android app has it; otherwise $2.99 in English, 2,99 € in German and
// French, and no amount in Spanish (the price differs across Spanish markets).
const FALLBACK_PRICE = { en: "$2.99", de: "2,99 €", fr: "2,99 €" };
export function oncePrice(storePrice) {
  const p = storePrice || FALLBACK_PRICE[base];
  return p ? t("{0} once", p) : t("one payment");
}

// <html lang>, title and share metadata, on every screen (screen readers pick
// their voice from <html lang>).
export function localizeDocument() {
  document.documentElement.lang = lang;
  if (lang === "en") return;
  document.title = t(document.title);
  for (const sel of ['meta[name="description"]', 'meta[property="og:title"]', 'meta[name="twitter:title"]']) {
    const m = document.querySelector(sel);
    if (m) m.setAttribute("content", t(m.getAttribute("content")));
  }
}
