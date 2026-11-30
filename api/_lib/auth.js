// Panelga kirish: bitta parol (ADMIN_PASSWORD), imzolangan cookie.
import crypto from "node:crypto";

const SECRET = process.env.SESSION_SECRET || "";
const PASS = process.env.ADMIN_PASSWORD || "";
const COOKIE = "adm";
const TTL = 30 * 24 * 3600 * 1000;

const sign = (s) => crypto.createHmac("sha256", SECRET).update(s).digest("base64url");
const safeEq = (a, b) => {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};
const cookie = (value, age) => `${COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${age}`;

export const configured = () => Boolean(SECRET && PASS);
export const checkPassword = (pw) => configured() && safeEq(pw || "", PASS);
// Parol almashtirilsa, eski kirishlar ham bekor bo'ladi (imzoga parol qo'shilgan)
const stamp = (exp) => sign(`${exp}.${PASS}`);
export function issue(res) {
  const exp = Date.now() + TTL;
  res.setHeader("Set-Cookie", cookie(`${exp}.${stamp(exp)}`, TTL / 1000));
}
export const clear = (res) => res.setHeader("Set-Cookie", cookie("", 0));
export function loggedIn(req) {
  if (!configured()) return false;
  const raw = (req.headers.cookie || "").split(/;\s*/).find((c) => c.startsWith(COOKIE + "="));
  if (!raw) return false;
  const [exp, sig] = raw.slice(COOKIE.length + 1).split(".");
  return Boolean(sig && Number(exp) > Date.now() && safeEq(stamp(exp), sig));
}
