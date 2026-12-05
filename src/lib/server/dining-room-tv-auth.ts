import "server-only";
import { createHmac, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { validTvPassword } from "@/lib/dining-room-tv";

const derive = promisify(scrypt);
const DAY = 86_400;
export const TV_SESSION_SECONDS = 30 * DAY;
export const TV_SESSION_COOKIE = "dining-room-tv-session-v1";

export async function hashTvPassword(password: string) {
  if (!validTvPassword(password)) throw new Error("Choose a password with 12–128 characters.");
  const salt = randomBytes(16).toString("hex");
  const digest = await derive(password, salt, 64) as Buffer;
  return `s1:${salt}:${digest.toString("hex")}`;
}

export async function verifyTvPassword(password: unknown, hash: string) {
  if (!validTvPassword(password)) return false;
  const normalized = /^s1:([a-f0-9]{32}):([a-f0-9]{128})$/.exec(hash);
  if (!normalized) return false;
  const actual = await derive(password, normalized[1], 64) as Buffer;
  return timingSafeEqual(actual, Buffer.from(normalized[2], "hex"));
}

function signature(expires: string, nonce: string, key: string) {
  return createHmac("sha256", key).update(`dining-room-tv:v1:${expires}:${nonce}`).digest("hex");
}

export function issueTvSession(key: string, now = Date.now()) {
  const expires = String(Math.floor(now / 1000) + TV_SESSION_SECONDS);
  const nonce = randomBytes(16).toString("hex");
  return `${expires}.${nonce}.${signature(expires, nonce, key)}`;
}

export function validTvSession(token: string | undefined, key: string, now = Date.now()) {
  const match = /^(\d{10})\.([a-f0-9]{32})\.([a-f0-9]{64})$/.exec(token ?? "");
  if (!match || Number(match[1]) <= Math.floor(now / 1000)) return false;
  return timingSafeEqual(Buffer.from(match[3], "hex"), Buffer.from(signature(match[1], match[2], key), "hex"));
}
