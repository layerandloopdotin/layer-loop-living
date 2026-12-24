import "@tanstack/react-start/server-only";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { AfterSalesMedia } from "@/lib/account";

export const MEDIA_DIR = path.resolve(process.cwd(), ".data", "after-sales-media");
export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
export const MAX_VIDEO_BYTES = 40 * 1024 * 1024;
export const SAFE_MEDIA_FILENAME_RE = /^[a-zA-Z0-9_-]{1,160}\.(jpg|jpeg|png|webp|mp4|webm|mov)$/;

const fallbackMediaKey = randomBytes(32);

function mediaSigningKey(): Buffer | string {
  return process.env["ADMIN_SESSION_SECRET"] || fallbackMediaKey;
}

export function resolveSafeMediaPath(fileName: string): string | null {
  if (!SAFE_MEDIA_FILENAME_RE.test(fileName) || fileName.includes("..")) return null;
  const resolved = path.resolve(MEDIA_DIR, fileName);
  if (!resolved.startsWith(MEDIA_DIR + path.sep)) return null;
  return resolved;
}

export function signMediaAccessUrl(fileName: string, ttlMs = 6 * 60 * 60 * 1000): string {
  const exp = Date.now() + ttlMs;
  const payload = `${fileName}:${exp}`;
  const sig = createHmac("sha256", mediaSigningKey()).update(payload).digest("base64url");
  return `/api/after-sales/media/${encodeURIComponent(fileName)}?t=${exp}.${sig}`;
}

export function verifyMediaAccessToken(fileName: string, token: string | null): boolean {
  if (!token || !SAFE_MEDIA_FILENAME_RE.test(fileName)) return false;
  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const [expStr, sig] = parts;
  if (!expStr || !sig || !/^\d+$/.test(expStr)) return false;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp < Date.now()) return false;
  const expected = createHmac("sha256", mediaSigningKey())
    .update(`${fileName}:${expStr}`)
    .digest("base64url");
  const actualBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expected);
  if (actualBuf.length !== expectedBuf.length) return false;
  return timingSafeEqual(actualBuf, expectedBuf);
}

export type DetectedMediaType = {
  kind: "image" | "video";
  ext: "jpg" | "png" | "webp" | "mp4" | "webm" | "mov";
  mime: string;
};

/** Inspects file magic bytes instead of trusting client-provided Content-Type or filename extension. */
export function detectAllowedMediaType(bytes: Buffer, declaredMime: string): DetectedMediaType | null {
  if (bytes.length < 12) return null;

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { kind: "image", ext: "jpg", mime: "image/jpeg" };
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return { kind: "image", ext: "png", mime: "image/png" };
  }
  // WEBP: "RIFF"...."WEBP"
  if (
    bytes.subarray(0, 4).toString("ascii") === "RIFF" &&
    bytes.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return { kind: "image", ext: "webp", mime: "image/webp" };
  }
  // WebM / Matroska: 1A 45 DF A3
  if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) {
    return { kind: "video", ext: "webm", mime: "video/webm" };
  }
  // MP4 / MOV ISO BMFF: "ftyp" at offset 4
  if (bytes.subarray(4, 8).toString("ascii") === "ftyp") {
    const brand = bytes.subarray(8, 12).toString("ascii");
    if (brand === "qt  " || declaredMime === "video/quicktime") {
      return { kind: "video", ext: "mov", mime: "video/quicktime" };
    }
    return { kind: "video", ext: "mp4", mime: "video/mp4" };
  }
  return null;
}

export function sanitizeDisplayFileName(raw: string, fallback: string): string {
  const base = raw
    .replace(/[/\\]/g, "_")
    .replace(/[^\w.\- ()]/g, "")
    .trim()
    .slice(0, 120);
  return base || fallback;
}

export function writeAfterSalesMediaFile(
  fileName: string,
  bytes: Buffer,
): void {
  const safePath = resolveSafeMediaPath(fileName);
  if (!safePath) throw new Error("Invalid media file path");
  fs.mkdirSync(MEDIA_DIR, { recursive: true });
  fs.writeFileSync(safePath, bytes);
}

export function hydrateSignedMediaUrls<T extends { after_sales_request?: { media: AfterSalesMedia[] } | null }>(
  order: T,
): T {
  const req = order.after_sales_request;
  if (!req || !Array.isArray(req.media) || req.media.length === 0) return order;
  return {
    ...order,
    after_sales_request: {
      ...req,
      media: req.media.map((m) => ({
        ...m,
        url: SAFE_MEDIA_FILENAME_RE.test(m.file_name) ? signMediaAccessUrl(m.file_name) : m.url,
      })),
    },
  };
}
