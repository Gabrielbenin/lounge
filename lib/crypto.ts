import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

export function hashPassword(password: string) {
  const salt = randomBytes(16);
  return `${salt.toString("hex")}:${scryptSync(password, salt, 32).toString("hex")}`;
}

export function verifyPassword(password: string, stored: string) {
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) return false;
  const expected = Buffer.from(hash, "hex");
  if (expected.length !== 32) return false;
  return timingSafeEqual(scryptSync(password, Buffer.from(salt, "hex"), 32), expected);
}

const mac = (body: string, secret: string) =>
  createHmac("sha256", secret).update(body).digest("hex");

// Cookie = usuario.expira.assinatura. O usuário só tem [a-z0-9_], então "." separa sem ambiguidade.
export function signSession(username: string, secret: string, ttlMs = 30 * 864e5) {
  const body = `${username}.${Date.now() + ttlMs}`;
  return `${body}.${mac(body, secret)}`;
}

export function readSession(value: string | undefined, secret: string, now = Date.now()) {
  const [username, exp, sig] = (value ?? "").split(".");
  if (!username || !exp || !sig) return null;
  const good = mac(`${username}.${exp}`, secret);
  if (sig.length !== good.length || !timingSafeEqual(Buffer.from(sig), Buffer.from(good)))
    return null;
  return Number(exp) > now ? username : null;
}
