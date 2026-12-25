import { createFileRoute } from "@tanstack/react-router";
import crypto from "node:crypto";

export const Route = createFileRoute("/api/pay/verify")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        try {
          const keySecret = process.env["RAZORPAY_KEY_SECRET"];
          if (!keySecret)
            return Response.json({ ok: false, message: "Online payment is not configured." }, { status: 503 });
          const body = await request.json().catch(() => null);
          const oid = String(body?.razorpay_order_id ?? "");
          const pid = String(body?.razorpay_payment_id ?? "");
          const sig = String(body?.razorpay_signature ?? "");
          const orderId = String(body?.orderId ?? "");
          if (!oid || !pid || !sig)
            return Response.json({ ok: false, message: "Bad request" }, { status: 400 });
          const expected = crypto
            .createHmac("sha256", keySecret)
            .update(oid + "|" + pid)
            .digest("hex");
          const a = Buffer.from(expected);
          const b = Buffer.from(sig);
          if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
            return Response.json({ ok: false, message: "Payment verification failed." });
          }
          // Mark the saved order paid. The server-side store is the primary admin
          // view (Layer & Loop v5+ order model); the Supabase `orders` row (signed-in
          // customers only) is updated best-effort, with a timeline event so the
          // payment survives container restarts.
          if (orderId) {
            try {
              const { updateServerOrder } = await import("@/lib/orders.server");
              await updateServerOrder(orderId, { payment_status: "paid" });
            } catch (e) {
              console.error("pay/verify store update failed", e);
            }
            try {
              const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
              const now = new Date().toISOString();
              const { data: existing } = await supabaseAdmin
                .from("orders")
                .select("payment_label")
                .eq("id", orderId)
                .limit(1)
                .maybeSingle();
              if (existing) {
                const label = existing.payment_label
                  ? `${existing.payment_label} (paid)`
                  : "paid";
                await supabaseAdmin
                  .from("orders")
                  .update({ payment_label: label })
                  .eq("id", orderId);
                await supabaseAdmin.from("order_events").insert({
                  id: crypto.randomUUID(),
                  order_id: orderId,
                  status: "paid",
                  note: `Razorpay payment verified · ${pid.slice(0, 12)}`,
                  created_at: now,
                });
              }
            } catch (e) {
              console.error("pay/verify supabase mirror failed", e);
            }
          }
          return Response.json({ ok: true });
        } catch (e) {
          console.error("pay/verify error", e);
          return Response.json({ ok: false, message: "Server error" }, { status: 500 });
        }
      },
    },
  },
});
