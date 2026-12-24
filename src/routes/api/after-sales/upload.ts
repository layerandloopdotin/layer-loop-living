import { createFileRoute } from "@tanstack/react-router";
import { randomBytes, randomUUID } from "node:crypto";
import type { AfterSalesMedia } from "@/lib/account";
import {
  MAX_IMAGE_BYTES,
  MAX_VIDEO_BYTES,
  detectAllowedMediaType,
  sanitizeDisplayFileName,
  signMediaAccessUrl,
  writeAfterSalesMediaFile,
} from "@/lib/after-sales-media.server";
import { authenticateAdminCaller, authenticateSignedInCustomer } from "@/lib/admin-session.server";
import { getServerOrderById } from "@/lib/orders.server";

export const Route = createFileRoute("/api/after-sales/upload")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        try {
          const customer = await authenticateSignedInCustomer().catch(() => null);
          const admin = customer ? null : await authenticateAdminCaller().catch(() => null);
          if (!customer && !admin) {
            return new Response(JSON.stringify({ error: "Sign in required to upload unboxing proof." }), {
              status: 401,
              headers: { "content-type": "application/json" },
            });
          }

          const contentType = request.headers.get("content-type") ?? "";
          if (!contentType.includes("multipart/form-data")) {
            return new Response(JSON.stringify({ error: "Expected multipart file upload." }), {
              status: 400,
              headers: { "content-type": "application/json" },
            });
          }

          const form = await request.formData();
          const orderId = String(form.get("orderId") ?? "").trim();
          const file = form.get("file");

          if (!orderId || !/^[a-zA-Z0-9_-]{1,128}$/.test(orderId)) {
            return new Response(JSON.stringify({ error: "Valid order ID required." }), {
              status: 400,
              headers: { "content-type": "application/json" },
            });
          }

          const order = getServerOrderById(orderId);
          if (order && customer) {
            const isOwner =
              order.user_id === customer.uid ||
              (customer.email && order.customer_email.toLowerCase() === customer.email.toLowerCase());
            const isAdmin = await authenticateAdminCaller().then(() => true, () => false);
            if (!isOwner && !isAdmin) {
              return new Response(JSON.stringify({ error: "You do not have access to this order." }), {
                status: 403,
                headers: { "content-type": "application/json" },
              });
            }
          }

          if (!(file instanceof File)) {
            return new Response(JSON.stringify({ error: "No file received." }), {
              status: 400,
              headers: { "content-type": "application/json" },
            });
          }

          if (file.size === 0 || file.size > MAX_VIDEO_BYTES) {
            return new Response(JSON.stringify({ error: "File must be between 1 byte and 40 MB." }), {
              status: 400,
              headers: { "content-type": "application/json" },
            });
          }

          const bytes = Buffer.from(await file.arrayBuffer());
          const detected = detectAllowedMediaType(bytes, file.type);
          if (!detected) {
            return new Response(
              JSON.stringify({
                error: "Only JPG, PNG, WebP images and MP4, WebM, MOV unboxing videos are allowed.",
              }),
              { status: 400, headers: { "content-type": "application/json" } },
            );
          }

          if (detected.kind === "image" && bytes.length > MAX_IMAGE_BYTES) {
            return new Response(JSON.stringify({ error: "Each image must be 8 MB or smaller." }), {
              status: 400,
              headers: { "content-type": "application/json" },
            });
          }

          const token = randomBytes(12).toString("hex");
          const fileName = `${orderId.slice(0, 36)}-${token}.${detected.ext}`;
          writeAfterSalesMediaFile(fileName, bytes);

          const media: AfterSalesMedia = {
            id: randomUUID(),
            file_name: fileName,
            url: signMediaAccessUrl(fileName),
            name: sanitizeDisplayFileName(file.name, `unboxing.${detected.ext}`),
            kind: detected.kind,
            mime_type: detected.mime,
            size_bytes: bytes.length,
          };

          return new Response(JSON.stringify({ media }), {
            status: 200,
            headers: {
              "content-type": "application/json",
              "x-content-type-options": "nosniff",
            },
          });
        } catch (err) {
          console.error("[after-sales/upload] Error:", err);
          return new Response(JSON.stringify({ error: "Could not save uploaded file." }), {
            status: 500,
            headers: { "content-type": "application/json" },
          });
        }
      },
    },
  },
});
