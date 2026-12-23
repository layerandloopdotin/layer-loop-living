import "@tanstack/react-start/server-only";
import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { ADMIN_DOMAIN } from "@/lib/admin-login";

type StoredCredential = {
  username: string;
  salt: string;
  hash: string;
};

type AdminTokenPayload = {
  sub: string;
  username: string;
  role: "admin";
  exp: number;
};

const fallbackSigningKey = randomBytes(32);
let claimedCredential: StoredCredential | null = null;

function signingKey(): Buffer | string {
  return process.env["ADMIN_SESSION_SECRET"] || fallbackSigningKey;
}

function hashPassword(password: string, salt: string): string {
  return scryptSync(password, salt, 64).toString("hex");
}

function verifyHash(password: string, salt: string, expectedHex: string): boolean {
  const actual = Buffer.from(hashPassword(password, salt), "hex");
  const expected = Buffer.from(expectedHex, "hex");
  if (actual.length !== expected.length) return false;
  return timingSafeEqual(actual, expected);
}

function safeEqualText(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ab.length !== bb.length) return false;
  return timingSafeEqual(ab, bb);
}

function envCredentials(): { username: string; passcode: string } | null {
  const passcode = process.env["ADMIN_PASSCODE"]?.trim();
  if (!passcode) return null;
  const username = (process.env["ADMIN_USERNAME"]?.trim() || "admin").toLowerCase();
  return { username, passcode };
}

export function getLocalAdminStatus(): {
  hasCustomLogin: boolean;
  currentUsername: string | null;
  envManaged: boolean;
} {
  const env = envCredentials();
  if (env) {
    return { hasCustomLogin: true, currentUsername: env.username, envManaged: true };
  }
  if (claimedCredential) {
    return {
      hasCustomLogin: true,
      currentUsername: claimedCredential.username,
      envManaged: false,
    };
  }
  return { hasCustomLogin: false, currentUsername: null, envManaged: false };
}

export function claimInitialLocalAdmin(username: string, password: string): {
  username: string;
  token: string;
} {
  const status = getLocalAdminStatus();
  if (status.hasCustomLogin) {
    throw new Error("Admin login is already configured. Sign in to reset it.");
  }
  const cleanUser = username.trim().toLowerCase().replace(new RegExp(`@${ADMIN_DOMAIN}$`), "");
  const salt = randomBytes(16).toString("hex");
  const hash = hashPassword(password, salt);
  claimedCredential = { username: cleanUser, salt, hash };
  return { username: cleanUser, token: signAdminSessionToken(cleanUser) };
}

export function setLocalAdminCredentials(username: string, password: string): {
  username: string;
} {
  if (envCredentials()) {
    throw new Error("Admin login is managed by server environment variables.");
  }
  const cleanUser = username.trim().toLowerCase().replace(new RegExp(`@${ADMIN_DOMAIN}$`), "");
  const salt = randomBytes(16).toString("hex");
  const hash = hashPassword(password, salt);
  claimedCredential = { username: cleanUser, salt, hash };
  return { username: cleanUser };
}

export function verifyLocalAdminLogin(username: string, password: string): {
  username: string;
  token: string;
} {
  const cleanUser = username.trim().toLowerCase().replace(new RegExp(`@${ADMIN_DOMAIN}$`), "");
  const env = envCredentials();
  if (env) {
    if (!safeEqualText(cleanUser, env.username) || !safeEqualText(password, env.passcode)) {
      throw new Error("Wrong username or password");
    }
    return { username: env.username, token: signAdminSessionToken(env.username) };
  }
  if (!claimedCredential) {
    throw new Error("No admin login is set up yet. Set one below or continue with Google.");
  }
  if (
    !safeEqualText(cleanUser, claimedCredential.username) ||
    !verifyHash(password, claimedCredential.salt, claimedCredential.hash)
  ) {
    throw new Error("Wrong username or password");
  }
  return { username: claimedCredential.username, token: signAdminSessionToken(claimedCredential.username) };
}

export function signAdminSessionToken(username: string): string {
  const payload: AdminTokenPayload = {
    sub: `local-admin:${username}`,
    username,
    role: "admin",
    exp: Date.now() + 8 * 60 * 60 * 1000,
  };
  const body = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = createHmac("sha256", signingKey()).update(body).digest("base64url");
  return `lladmin.${body}.${sig}`;
}

export function verifyAdminSessionToken(token: string): AdminTokenPayload | null {
  if (!token || !token.startsWith("lladmin.")) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [, body, sig] = parts;
  if (!body || !sig) return null;
  const expected = createHmac("sha256", signingKey()).update(body).digest("base64url");
  if (!safeEqualText(sig, expected)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as AdminTokenPayload;
    if (parsed.role !== "admin" || !parsed.username || typeof parsed.exp !== "number") return null;
    if (parsed.exp < Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}
