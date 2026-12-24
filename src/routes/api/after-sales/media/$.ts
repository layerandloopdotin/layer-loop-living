import { createFileRoute } from "@tanstack/react-router";
import fs from "node:fs";
import { Readable } from "node:stream";
import {
  resolveSafeMediaPath,
  verifyMediaAccessToken,
} from "@/lib/after-sales-media.server";

const MIME_BY_EXT: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  mp4: "video/mp4",
  webm: "video/webm",
  mov: "video/quicktime",
};

export const Route = createFileRoute("/api/after-sales/media/$")({
  server: {
    handlers: {
      GET: async ({ params, request }) => {
        const fileName = params._splat ?? "";
        const url = new URL(request.url);
        const token = url.searchParams.get("t");

        if (!verifyMediaAccessToken(fileName, token)) {
          return new Response("Forbidden", { status: 403 });
        }

        const safePath = resolveSafeMediaPath(fileName);
        if (!safePath || !fs.existsSync(safePath)) {
          return new Response("Not found", { status: 404 });
        }

        const ext = fileName.split(".").pop()?.toLowerCase() ?? "";
        const contentType = MIME_BY_EXT[ext] ?? "application/octet-stream";
        const stat = fs.statSync(safePath);
        const totalSize = stat.size;
        const range = request.headers.get("range");

        const baseHeaders: Record<string, string> = {
          "content-type": contentType,
          "accept-ranges": "bytes",
          "cache-control": "private, max-age=300",
          "content-security-policy": "default-src 'none'; sandbox",
          "x-content-type-options": "nosniff",
        };

        if (range) {
          const match = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
          if (!match) {
            return new Response("Invalid Range", {
              status: 416,
              headers: { "content-range": `bytes */${totalSize}` },
            });
          }
          const start = match[1] ? Number(match[1]) : 0;
          const end = match[2] ? Math.min(Number(match[2]), totalSize - 1) : totalSize - 1;
          if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= totalSize) {
            return new Response("Range Not Satisfiable", {
              status: 416,
              headers: { "content-range": `bytes */${totalSize}` },
            });
          }
          const stream = fs.createReadStream(safePath, { start, end });
          return new Response(Readable.toWeb(stream) as ReadableStream, {
            status: 206,
            headers: {
              ...baseHeaders,
              "content-range": `bytes ${start}-${end}/${totalSize}`,
              "content-length": String(end - start + 1),
            },
          });
        }

        const stream = fs.createReadStream(safePath);
        return new Response(Readable.toWeb(stream) as ReadableStream, {
          status: 200,
          headers: {
            ...baseHeaders,
            "content-length": String(totalSize),
          },
        });
      },
    },
  },
});
