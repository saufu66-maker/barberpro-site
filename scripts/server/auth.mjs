import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const scrypt = promisify(scryptCallback);

export const SESSION_COOKIE = "barberpro_admin";
export const SESSION_TTL_SECONDS = 43200; // 12 часов
export const SESSION_TTL_REMEMBER_SECONDS = 2592000; // 30 дней

const SCRYPT_DEFAULTS = { N: 16384, r: 8, p: 1, keylen: 64, maxmem: 64 * 1024 * 1024 };

export async function hashPassword(password) {
  const salt = randomBytes(16);
  const derived = await scrypt(password, salt, SCRYPT_DEFAULTS.keylen, {
    N: SCRYPT_DEFAULTS.N,
    r: SCRYPT_DEFAULTS.r,
    p: SCRYPT_DEFAULTS.p,
    maxmem: SCRYPT_DEFAULTS.maxmem
  });
  return {
    algorithm: "scrypt",
    salt: salt.toString("hex"),
    hash: Buffer.from(derived).toString("hex"),
    keylen: SCRYPT_DEFAULTS.keylen,
    N: SCRYPT_DEFAULTS.N,
    r: SCRYPT_DEFAULTS.r,
    p: SCRYPT_DEFAULTS.p,
    createdAt: new Date().toISOString()
  };
}

export function constantTimeEqual(left, right) {
  const digestA = createHash("sha256").update(String(left), "utf8").digest();
  const digestB = createHash("sha256").update(String(right), "utf8").digest();
  return timingSafeEqual(digestA, digestB);
}

export async function verifyPassword(password, record) {
  if (!record || typeof record.salt !== "string" || typeof record.hash !== "string") return false;
  let expected;
  let salt;
  try {
    expected = Buffer.from(record.hash, "hex");
    salt = Buffer.from(record.salt, "hex");
  } catch {
    return false;
  }
  if (expected.length === 0 || salt.length === 0) return false;
  const keylen = expected.length;
  const N = Number.isInteger(record.N) && record.N >= 1024 && record.N <= 1048576 ? record.N : SCRYPT_DEFAULTS.N;
  const r = Number.isInteger(record.r) && record.r >= 1 && record.r <= 32 ? record.r : SCRYPT_DEFAULTS.r;
  const p = Number.isInteger(record.p) && record.p >= 1 && record.p <= 16 ? record.p : SCRYPT_DEFAULTS.p;
  let derived;
  try {
    const result = await scrypt(password, salt, keylen, { N, r, p, maxmem: 128 * 1024 * 1024 });
    derived = Buffer.from(result);
  } catch {
    return false;
  }
  if (derived.length !== expected.length) return false;
  return timingSafeEqual(derived, expected);
}

export function createSessionStore() {
  const sessions = new Map();
  const prune = (now) => {
    for (const [token, expiresAt] of sessions) {
      if (expiresAt <= now) sessions.delete(token);
    }
  };
  return {
    create(ttlMs, now = Date.now()) {
      prune(now);
      const token = randomBytes(32).toString("hex");
      sessions.set(token, now + ttlMs);
      return token;
    },
    get(token, now = Date.now()) {
      if (typeof token !== "string" || token.length === 0) return false;
      const expiresAt = sessions.get(token);
      if (expiresAt === undefined) return false;
      if (expiresAt <= now) {
        sessions.delete(token);
        return false;
      }
      return true;
    },
    delete(token) {
      if (typeof token === "string") sessions.delete(token);
    }
  };
}

export function createSlidingWindowLimiter({ limit, windowMs }) {
  const hits = new Map();

  const pruneKey = (key, now) => {
    const list = hits.get(key);
    if (!list) return [];
    const fresh = list.filter((timestamp) => now - timestamp < windowMs);
    if (fresh.length > 0) hits.set(key, fresh);
    else hits.delete(key);
    return fresh;
  };

  const pruneAll = (now, keepKey) => {
    if (hits.size <= 5000) return;
    for (const existing of [...hits.keys()]) {
      if (existing !== keepKey) pruneKey(existing, now);
      if (hits.size <= 1000) break;
    }
  };

  return {
    consume(key, now = Date.now()) {
      const list = pruneKey(key, now);
      if (list.length >= limit) return false;
      list.push(now);
      hits.set(key, list);
      pruneAll(now, key);
      return true;
    },
    isLimited(key, now = Date.now()) {
      pruneAll(now, key);
      return pruneKey(key, now).length >= limit;
    },
    record(key, now = Date.now()) {
      const list = pruneKey(key, now);
      list.push(now);
      hits.set(key, list);
      pruneAll(now, key);
    },
    reset(key) {
      hits.delete(key);
    }
  };
}

function secureSuffix(secure) {
  return secure ? "; Secure" : "";
}

export function sessionCookie(token, { maxAgeSeconds, secure }) {
  return `${SESSION_COOKIE}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAgeSeconds}${secureSuffix(secure)}`;
}

export function clearSessionCookie({ secure }) {
  return `${SESSION_COOKIE}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0${secureSuffix(secure)}`;
}
