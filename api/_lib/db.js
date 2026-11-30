// Neon Postgres ulanishi va jadvallar (birinchi so'rovda avtomatik yaratiladi).
import { neon } from "@neondatabase/serverless";

const URL = process.env.DATABASE_URL || process.env.POSTGRES_URL || "";
// globalThis.__TEST_SQL__ — faqat mahalliy sinov uchun (xotiradagi Postgres)
export const sql = globalThis.__TEST_SQL__ || (URL ? neon(URL) : null);

let ready = null;
export function ensureSchema() {
  if (!sql) return Promise.reject(new Error("no_database"));
  if (!ready) {
    ready = (async () => {
      // Bitta qator = bitta tashrif; video bo'yicha raqamlar shu qatorda o'sib boradi
      await sql(`CREATE TABLE IF NOT EXISTS vsl_sessions (
        sid TEXT PRIMARY KEY, vid TEXT NOT NULL,
        ts TIMESTAMPTZ NOT NULL DEFAULT now(), updated TIMESTAMPTZ NOT NULL DEFAULT now(),
        utm_source TEXT, utm_campaign TEXT, utm_content TEXT, ref_host TEXT, q TEXT,
        device TEXT, os TEXT, browser TEXT, city TEXT,
        duration INTEGER NOT NULL DEFAULT 0, max_sec INTEGER NOT NULL DEFAULT 0, watched_sec INTEGER NOT NULL DEFAULT 0,
        started BOOLEAN NOT NULL DEFAULT false, ended BOOLEAN NOT NULL DEFAULT false,
        reached_cta BOOLEAN NOT NULL DEFAULT false, cta_clicked BOOLEAN NOT NULL DEFAULT false
      )`);
      await sql(`CREATE INDEX IF NOT EXISTS vsl_sessions_ts ON vsl_sessions (ts)`);
      await sql(`CREATE INDEX IF NOT EXISTS vsl_sessions_vid ON vsl_sessions (vid)`);
      await sql(`CREATE TABLE IF NOT EXISTS vsl_links (
        code TEXT PRIMARY KEY, name TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )`);
    })().catch((e) => { ready = null; throw e; });
  }
  return ready;
}
