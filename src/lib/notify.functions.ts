import { createServerFn } from "@tanstack/react-start";

const GATEWAY_URL = "https://connector-gateway.lovable.dev/whatsapp";

/**
 * Sends the shop's WhatsApp alert for a just-created order or custom request.
 * Callable by anyone (guests create requests), so it only acts on a matching
 * admin notification that is under 15 minutes old and not yet sent.
 */
export const notifyNewRequest = createServerFn({ method: "POST" })
  .inputValidator((input: { kind: "order" | "custom"; id: string }) => {
    if (input.kind !== "order" && input.kind !== "custom") throw new Error("bad kind");
    if (!/^[0-9a-f-]{36}$/i.test(String(input.id))) throw new Error("bad id");
    return { kind: input.kind, id: String(input.id) };
  })
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const since = new Date(Date.now() - 15 * 60_000).toISOString();
    const { data: claimed } = await supabaseAdmin
      .from("admin_notifications")
      .update({ sent_at: new Date().toISOString() })
      .eq("kind", data.kind)
      .eq("ref_id", data.id)
      .is("sent_at", null)
      .gte("created_at", since)
      .select("title")
      .maybeSingle();
    if (!claimed) return { sent: false };

    const { data: settings } = await supabaseAdmin.from("admin_settings").select("*").maybeSingle();
    const results: string[] = [];
    const lovableKey = process.env["LOVABLE_API_KEY"],
      waKey = process.env["WHATSAPP_API_KEY"];
    const to = settings?.notify_whatsapp?.replace(/\D/g, "");
    if (settings?.whatsapp_on && to && lovableKey && waKey) {
      const res = await fetch(`${GATEWAY_URL}/messages`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${lovableKey}`,
          "X-Connection-Api-Key": waKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          to: to.length === 10 ? `91${to}` : to,
          type: "text",
          text: { body: `Layer & Loop — ${claimed.title}. Open the admin panel to review.` },
        }),
      });
      if (!res.ok) console.error(`WhatsApp alert failed [${res.status}]: ${await res.text()}`);
      else results.push("whatsapp");
    }
    return { sent: results.length > 0 };
  });

/**
 * Sends an opt-in WhatsApp order summary to the customer via WhatsApp Cloud API
 * or the configured automation webhook (works across COD & online payment methods).
 */
export const sendCustomerWhatsappSummary = createServerFn({ method: "POST" })
  .inputValidator((input: { phone: string; summary: string; orderRef?: string }) => {
    const phone = String(input.phone ?? "").replace(/\D/g, "");
    const summary = String(input.summary ?? "").trim();
    if (phone.length < 10 || !summary) throw new Error("bad input");
    return {
      phone: phone.length === 10 ? `91${phone}` : phone,
      summary: summary.slice(0, 1500),
      orderRef: input.orderRef ? String(input.orderRef).slice(0, 40) : undefined,
    };
  })
  .handler(async ({ data }): Promise<{ sent: boolean; provider: "cloud_api" | "webhook" | "none" }> => {
    const lovableKey = process.env["LOVABLE_API_KEY"];
    const waKey = process.env["WHATSAPP_API_KEY"];
    if (lovableKey && waKey) {
      try {
        const res = await fetch(`${GATEWAY_URL}/messages`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${lovableKey}`,
            "X-Connection-Api-Key": waKey,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            messaging_product: "whatsapp",
            to: data.phone,
            type: "text",
            text: { body: data.summary },
          }),
          signal: AbortSignal.timeout(8000),
        });
        if (res.ok) return { sent: true, provider: "cloud_api" };
        console.error(`Customer WhatsApp summary failed [${res.status}]: ${await res.text()}`);
      } catch (e) {
        console.error("Customer WhatsApp summary error", e instanceof Error ? e.message : e);
      }
    }

    // Fallback to configured webhook URL (e.g., Make / Zapier / n8n / Wati / Interakt)
    try {
      const { listServerNotifications, validateSafeWebhookUrl } = await import("@/lib/orders.server");
      const rawUrl =
        listServerNotifications().settings.webhook_url?.trim() ||
        process.env["ORDER_WEBHOOK_URL"]?.trim() ||
        "";
      if (rawUrl) {
        const safeUrl = await validateSafeWebhookUrl(rawUrl);
        if (safeUrl) {
          const res = await fetch(safeUrl.toString(), {
            method: "POST",
            redirect: "error",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              event: "customer.whatsapp_summary",
              orderRef: data.orderRef ?? "",
              whatsapp: { customer: { to: data.phone, text: data.summary } },
            }),
            signal: AbortSignal.timeout(8000),
          });
          if (res.ok) return { sent: true, provider: "webhook" };
        }
      }
    } catch {
      /* ignore webhook fallback error */
    }

    return { sent: false, provider: "none" };
  });
