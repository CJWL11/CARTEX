/**
 * password.ts: password hashing with scrypt (built into Node's crypto).
 *
 * We NEVER store a password. We store a slow, salted hash of it:
 *   scrypt$N$r$p$<salt>$<hash>
 * "Slow" is the point: it makes guessing passwords from a stolen
 * database extremely expensive. The parameters are stored with each hash,
 * so they can be raised later without breaking existing accounts.
 */
import { randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from "node:crypto";

const N = 2 ** 15; // CPU/memory cost
const R = 8;
const P = 1;
const KEY_LENGTH = 64;
const MAX_MEM = 128 * 1024 * 1024;

function scryptAsync(password: string, salt: Buffer, keylen: number, opts: ScryptOptions): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, keylen, opts, (err, key) => (err ? reject(err) : resolve(key)));
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scryptAsync(password.normalize("NFKC"), salt, KEY_LENGTH, { N, r: R, p: P, maxmem: MAX_MEM });
  return `scrypt$${N}$${R}$${P}$${salt.toString("base64")}$${key.toString("base64")}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [algo, n, r, p, salt, hash] = stored.split("$");
  if (algo !== "scrypt" || !n || !r || !p || !salt || !hash) return false;
  const params = { N: Number(n), r: Number(r), p: Number(p) };
  if (!Number.isInteger(params.N) || params.N > 2 ** 20 || params.r > 32 || params.p > 16) return false;

  const expected = Buffer.from(hash, "base64");
  const actual = await scryptAsync(password.normalize("NFKC"), Buffer.from(salt, "base64"), expected.length, {
    ...params,
    maxmem: MAX_MEM,
  });
  // Constant-time comparison: doesn't leak how many bytes matched.
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

/**
 * When someone logs in with an email that doesn't exist, we still check
 * their password against this dummy hash. Both cases then take the same
 * time, so attackers can't use timing to discover which emails have accounts.
 */
let dummy: Promise<string> | null = null;
export const dummyHash = (): Promise<string> => (dummy ??= hashPassword(randomBytes(16).toString("hex")));
