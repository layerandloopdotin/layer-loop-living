import { createFileRoute } from "@tanstack/react-router";
import crypto from "node:crypto";

export const Route = createFileRoute("/api/pay/create")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        try {
          const keyId = process.env["RAZORPAY_KEY_ID"];
          const keySecret = process.env["RAZORPAY_KEY_SECRET"];
          if (!keyId || !keySecret)
            return Response.json({ ok: false, message: "Online payment is not configured." }, { status: 503 });
          const body = await request.json().catch(() => null);
          const amountInPaise = Number(body?.amountInPaise);
          const receipt = String(body?.receipt ?? "").slice(0, 40);
          if (!Number.isInteger(amountInPaise) || amountInPaise < 100 || !receipt) {
            return Response.json({ ok: false, message: "Bad request" }, { status: 400 });
          }
          const res = await fetch("https://api.razorpay.com/v1/orders", {
            method: "POST",
            headers: {
              Authorization:
                "Basic " + Buffer.from(keyId + ":" + keySecret).toString("base64"),
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ amount: amountInPaise, currency: "INR", receipt, payment_capture: 1 }),
          });
          const json = await res.json();
          if (!res.ok) {
            console.error("razorpay order create failed", res.status, json);
            return Response.json({ ok: false, message: "Payment gateway error - try again." }, { status: 502 });
          }
          return Response.json({
            ok: true,
            order: { id: json.id, amount: json.amount, currency: json.currency, keyId },
          });
        } catch (e) {
          console.error("pay/create error", e);
          return Response.json({ ok: false, message: "Server error" }, { status: 500 });
        }
      },
    },
  },
});
