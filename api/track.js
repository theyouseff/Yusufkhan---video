// Saytdan kelgan tashrif va video ma'lumotini yozadi. Doim 204 qaytaradi — sayt hech qachon sinmaydi.
import { sql, ensureSchema } from "./_lib/db.js";
import { parseUA, city, body, clip, BOT_RE } from "./_lib/util.js";

const sec = (v) => Math.max(0, Math.min(36000, Math.round(Number(v) || 0)));

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).end();
  try {
    const b = body(req);
    const ua = req.headers["user-agent"] || "";
    if (!sql || !b || typeof b.sid !== "string" || typeof b.vid !== "string" || !ua || BOT_RE.test(ua)) return res.status(204).end();
    await ensureSchema();
    const { device, os, browser } = parseUA(ua);
    const duration = sec(b.duration);
    const cap = (v) => (duration ? Math.min(sec(v), duration) : sec(v));
    await sql(
      `INSERT INTO vsl_sessions (sid, vid, utm_source, utm_campaign, utm_content, ref_host, q, device, os, browser, city,
         duration, max_sec, watched_sec, started, ended, reached_cta, cta_clicked)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)
       ON CONFLICT (sid) DO UPDATE SET updated = now(),
         duration = GREATEST(vsl_sessions.duration, EXCLUDED.duration),
         max_sec = GREATEST(vsl_sessions.max_sec, EXCLUDED.max_sec),
         watched_sec = GREATEST(vsl_sessions.watched_sec, EXCLUDED.watched_sec),
         started = vsl_sessions.started OR EXCLUDED.started,
         ended = vsl_sessions.ended OR EXCLUDED.ended,
         reached_cta = vsl_sessions.reached_cta OR EXCLUDED.reached_cta,
         cta_clicked = vsl_sessions.cta_clicked OR EXCLUDED.cta_clicked`,
      [clip(b.sid, 40), clip(b.vid, 40), clip(b.source, 100), clip(b.campaign, 100), clip(b.content, 100),
        clip(b.ref, 100), clip(b.q, 300), device, os, browser, clip(city(req), 80),
        duration, cap(b.max_sec), cap(b.watched_sec), b.started === true || b.watched_sec > 0, b.ended === true,
        b.reached_cta === true, b.cta_clicked === true],
    );
  } catch (err) {
    console.error("track error", err.message);
  }
  return res.status(204).end();
}
