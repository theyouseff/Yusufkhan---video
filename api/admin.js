// Admin panel API: ?a=me | login | logout | stats | link-add | link-del | forget
import { sql, ensureSchema } from "./_lib/db.js";
import { configured, checkPassword, issue, clear, loggedIn } from "./_lib/auth.js";
import { BUILTIN_LINKS, SOURCE_NAMES, DIRECT, deriveSource, body, clip } from "./_lib/util.js";

const TZ = 5 * 3600 * 1000; // Toshkent
const DAY = 86400000;

// Davr chegaralari (Toshkent vaqti bo'yicha kun boshidan)
function range(key) {
  const now = Date.now();
  const today = Math.floor((now + TZ) / DAY) * DAY - TZ;
  if (key === "today") return [today, now + 60000];
  if (key === "yesterday") return [today - DAY, today];
  const days = { "7": 7, "30": 30, "90": 90 }[key];
  return [days ? today - (days - 1) * DAY : 0, now + 60000];
}

// Har bir odam (vid) bo'yicha bitta yig'ma yozuv
function people(rows) {
  const m = new Map();
  for (const r of rows) {
    const p = m.get(r.vid) || { started: false, watched: 0, pct: 0, max: 0, reached: false, clicked: false };
    p.started = p.started || r.started;
    p.watched = Math.max(p.watched, r.watched_sec);
    p.max = Math.max(p.max, r.max_sec);
    if (r.duration) p.pct = Math.max(p.pct, r.watched_sec / r.duration);
    p.reached = p.reached || r.reached_cta;
    p.clicked = p.clicked || r.cta_clicked;
    m.set(r.vid, p);
  }
  return [...m.values()];
}

function summary(rows) {
  const list = people(rows);
  const count = (f) => list.filter(f).length;
  const watched = list.filter((p) => p.started).map((p) => p.watched).sort((a, b) => a - b);
  return {
    visitors: list.length,
    sessions: rows.length,
    play: count((p) => p.started),
    p25: count((p) => p.pct >= 0.25),
    p50: count((p) => p.pct >= 0.5),
    p75: count((p) => p.pct >= 0.75),
    p100: count((p) => p.pct >= 0.95),
    reached: count((p) => p.reached),
    clicked: count((p) => p.clicked),
    avgWatch: watched.length ? Math.round(watched.reduce((a, b) => a + b, 0) / watched.length) : 0,
    medianWatch: watched.length ? watched[Math.floor((watched.length - 1) / 2)] : 0,
  };
}

const group = (rows, keyOf) => {
  const m = new Map();
  for (const r of rows) {
    const k = keyOf(r);
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(r);
  }
  return m;
};

async function stats(req) {
  const [from, to] = range(String(req.query.range || "7"));
  const filter = String(req.query.source || "");
  const links = await sql("SELECT code, name FROM vsl_links ORDER BY created_at");
  const custom = Object.fromEntries(links.map((l) => [l.code, l.name]));
  const all = await sql(
    "SELECT * FROM vsl_sessions WHERE ts >= $1 AND ts < $2 ORDER BY ts DESC LIMIT 100000",
    [new Date(from).toISOString(), new Date(to).toISOString()],
  );
  for (const r of all) r.src = deriveSource(r.utm_source, r.ref_host, r.q, custom);
  const rows = filter ? all.filter((r) => r.src === filter) : all;

  // Manba ro'yxati doim filtrsiz hisoblanadi
  const names = new Set([...Object.values(SOURCE_NAMES), DIRECT, ...links.map((l) => l.name)]);
  const bySrcAll = group(all, (r) => r.src);
  for (const k of bySrcAll.keys()) names.add(k);
  const sourceList = [...names].map((name) => ({ name, visitors: new Set((bySrcAll.get(name) || []).map((r) => r.vid)).size }));

  const total = summary(rows);

  // Qaytib kelganlar: shu davrda bir necha marta yoki davrdan oldin ham kirgan
  const vids = [...new Set(rows.map((r) => r.vid))];
  const before = from && vids.length
    ? await sql("SELECT DISTINCT vid FROM vsl_sessions WHERE ts < $1 AND vid = ANY($2)", [new Date(from).toISOString(), vids])
    : [];
  const old = new Set(before.map((r) => r.vid));
  total.returning = [...group(rows, (r) => r.vid)].filter(([vid, s]) => s.length > 1 || old.has(vid)).length;

  // Grafik: 48 soatgacha — soatlik, aks holda kunlik
  const first = from || (rows.length ? new Date(rows[rows.length - 1].ts).getTime() : Date.now());
  const end = Math.min(to, Date.now());
  const step = end - first <= 2 * DAY ? 3600000 : DAY;
  const bucket = (t) => Math.floor((t + TZ) / step) * step;
  const byTime = group(rows, (r) => bucket(new Date(r.ts).getTime()));
  const chart = [];
  for (let t = bucket(first); t <= bucket(end) && chart.length < 400; t += step) {
    const s = summary(byTime.get(t) || []);
    const iso = new Date(t).toISOString();
    chart.push({
      label: step === DAY ? `${iso.slice(8, 10)}.${iso.slice(5, 7)}` : `${iso.slice(11, 13)}:00`,
      visitors: s.visitors, play: s.play, clicked: s.clicked,
    });
  }

  // Videoning har daqiqasida qancha odam qolgan (eng uzoq yetgan nuqta bo'yicha)
  const watchers = people(rows).filter((p) => p.started);
  const duration = rows.reduce((m, r) => Math.max(m, r.duration), 0);
  const retention = [];
  for (let t = 0; duration && t < duration; t += 60) {
    retention.push({ minute: t / 60, people: watchers.filter((p) => p.max >= t).length });
  }

  const table = (keyOf) => [...group(rows, keyOf)]
    .map(([name, list]) => ({ name, ...summary(list) }))
    .sort((a, b) => b.visitors - a.visitors);

  const online = await sql("SELECT vid, utm_source, ref_host, q FROM vsl_sessions WHERE updated > now() - interval '5 minutes'");

  return {
    total, chart, retention, duration, sourceList,
    online: new Set(online.filter((r) => !filter || deriveSource(r.utm_source, r.ref_host, r.q, custom) === filter).map((r) => r.vid)).size,
    sources: table((r) => r.src),
    campaigns: table((r) => (r.utm_campaign || r.utm_content ? `${r.utm_campaign || "—"} / ${r.utm_content || "—"}` : ""))
      .filter((c) => c.name),
    devices: table((r) => r.device),
    browsers: table((r) => r.browser),
    cities: table((r) => r.city || "Noma'lum").slice(0, 12),
    visits: rows.slice(0, 200).map((r) => ({
      ts: r.ts, src: r.src, campaign: r.utm_campaign, content: r.utm_content, device: r.device, os: r.os,
      browser: r.browser, city: r.city, started: r.started, watched: r.watched_sec, max: r.max_sec,
      duration: r.duration, reached: r.reached_cta, clicked: r.cta_clicked,
    })),
    links: [
      ...Object.entries(BUILTIN_LINKS).map(([code, [, , name]]) => ({ code, name, own: false })),
      ...links.map((l) => ({ code: l.code, name: l.name, own: true })),
    ],
  };
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const a = String(req.query.a || "");
  const send = (code, data) => res.status(code).json(data);
  try {
    // POST so'rovlar faqat JSON bilan (boshqa saytdan yuborib bo'lmasin)
    if (req.method === "POST" && !String(req.headers["content-type"] || "").startsWith("application/json")) return send(415, { error: "format" });
    const b = req.method === "POST" ? body(req) || {} : {};

    if (a === "login" && req.method === "POST") {
      if (!configured()) return send(500, { error: "Parol hali sozlanmagan (ADMIN_PASSWORD va SESSION_SECRET)." });
      if (!checkPassword(b.password)) {
        await new Promise((r) => setTimeout(r, 700));
        return send(401, { error: "Parol noto'g'ri." });
      }
      issue(res);
      return send(200, { ok: true });
    }
    if (a === "logout" && req.method === "POST") { clear(res); return send(200, { ok: true }); }
    if (!loggedIn(req)) return send(401, { error: "Kirish kerak." });
    if (a === "me") return send(200, { ok: true });

    if (!sql) return send(500, { error: "Baza ulanmagan (DATABASE_URL yo'q)." });
    await ensureSchema();

    if (a === "stats") return send(200, await stats(req));

    if (a === "link-add" && req.method === "POST") {
      const name = String(b.name || "").trim().slice(0, 60);
      const code = String(b.code || "").trim().toLowerCase();
      if (!name) return send(400, { error: "Havola nomini yozing." });
      if (!/^[a-z0-9_-]{2,40}$/.test(code)) return send(400, { error: "Kod faqat a-z, 0-9, _ va - dan iborat bo'lsin (2–40 belgi)." });
      if (Object.hasOwn(BUILTIN_LINKS, code) || Object.hasOwn(SOURCE_NAMES, code)) return send(400, { error: "Bu kod tayyor havolada band." });
      if (Object.values(SOURCE_NAMES).includes(name) || name === DIRECT) return send(400, { error: "Bu nom tayyor manbada band." });
      const done = await sql("INSERT INTO vsl_links (code, name) VALUES ($1, $2) ON CONFLICT (code) DO NOTHING RETURNING code", [code, name]);
      return done.length ? send(200, { ok: true }) : send(400, { error: "Bunday kodli havola allaqachon bor." });
    }
    if (a === "link-del" && req.method === "POST") {
      await sql("DELETE FROM vsl_links WHERE code = $1", [clip(b.code, 40)]);
      return send(200, { ok: true });
    }
    if (a === "forget" && req.method === "POST") {
      const gone = await sql("DELETE FROM vsl_sessions WHERE vid = $1 RETURNING sid", [clip(b.vid, 40)]);
      return send(200, { ok: true, deleted: gone.length });
    }
    return send(404, { error: "Topilmadi." });
  } catch (err) {
    console.error("admin error", err.message);
    return send(500, { error: "Serverda xato. Birozdan so'ng qayta urinib ko'ring." });
  }
}
