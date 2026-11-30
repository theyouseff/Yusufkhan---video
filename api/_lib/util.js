// Umumiy yordamchilar: manbani aniqlash, qurilma, so'rov tanasi.

// Tayyor manbalar: qisqa kod → [utm_source, utm_medium, paneldagi nom]
export const BUILTIN_LINKS = {
  is: ["instagram_stories", "stories", "Instagram storis"],
  id: ["instagram_direct", "direct", "Instagram direct"],
  tg: ["telegram_channel", "channel", "Telegram kanal"],
  yv: ["youtube_video", "video", "YouTube video"],
  yb: ["youtube_bio", "bio", "YouTube bio"],
};
export const SOURCE_NAMES = Object.fromEntries(Object.values(BUILTIN_LINKS).map(([src, , name]) => [src, name]));
export const DIRECT = "To'g'ridan-to'g'ri";

export const BOT_RE = /bot|crawl|spider|preview|lighthouse|headless|vercel|screenshot|pagespeed|gtmetrix|pingdom|uptime|facebookexternalhit|facebot|meta-external|bytespider|slurp|scrapy|monitor|checker|validator|inspect|adsbot|mediapartners|telegrambot|whatsapp|python|curl|wget|node-fetch|axios|go-http|java\//i;

// Tashrif manbai: 1) UTM, 2) tashqi sayt (referrer), 3) hech narsa yo'q
export function deriveSource(utmSource, host, q, custom = {}) {
  const u = String(utmSource || "").toLowerCase().trim();
  if (u) return SOURCE_NAMES[u] || (Object.hasOwn(custom, u) ? custom[u] : u);
  const h = String(host || "").replace(/^www\./, "");
  if (h && h !== "mirkamol-nosirovich.vercel.app") {
    if (/instagram/.test(h)) return "Instagram (UTM'siz)";
    if (/(^|\.)t\.me$|telegram/.test(h)) return "Telegram (UTM'siz)";
    if (/youtu/.test(h)) return "YouTube (UTM'siz)";
    if (/facebook|fb\.|messenger/.test(h)) return "Facebook";
    if (/google\./.test(h)) return "Google";
    if (/yandex/.test(h)) return "Yandex";
    return h;
  }
  return String(q || "").replace(/^\?/, "").trim() ? "Boshqa havola (parametrli)" : DIRECT;
}

export const cleanTag = (v) => String(v || "").trim().replace(/\s+/g, "_").replace(/[^\p{L}\p{N}_.-]/gu, "").slice(0, 60);

export function parseUA(ua = "") {
  const device = /iPad|Tablet/i.test(ua) ? "Planshet" : /Mobi|Android|iPhone/i.test(ua) ? "Telefon" : "Kompyuter";
  const os = /iPhone|iPad/i.test(ua) ? "iOS" : /Android/i.test(ua) ? "Android" : /Windows/i.test(ua) ? "Windows" : /Mac OS/i.test(ua) ? "macOS" : "Boshqa";
  const browser = /Instagram/i.test(ua) ? "Instagram ichida" : /Telegram/i.test(ua) ? "Telegram ichida" : /FBAN|FBAV/i.test(ua) ? "Facebook ichida"
    : /YaBrowser/i.test(ua) ? "Yandex" : /Edg\//i.test(ua) ? "Edge" : /OPR\//i.test(ua) ? "Opera" : /Chrome\/|CriOS/i.test(ua) ? "Chrome"
    : /Safari\//i.test(ua) ? "Safari" : /Firefox\//i.test(ua) ? "Firefox" : "Boshqa";
  return { device, os, browser };
}

export function city(req) {
  const c = (req.headers || {})["x-vercel-ip-city"] || "";
  try { return decodeURIComponent(c); } catch { return c; }
}

export function body(req) {
  let b = req.body;
  if (Buffer.isBuffer(b)) b = b.toString("utf8");
  if (typeof b === "string") { try { b = JSON.parse(b); } catch { b = null; } }
  return b && typeof b === "object" ? b : null;
}

export const clip = (v, n = 200) => (v == null || v === "" ? null : String(v).slice(0, n));
