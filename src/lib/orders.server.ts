import "@tanstack/react-start/server-only";
import { randomUUID } from "node:crypto";
import { lookup } from "node:dns/promises";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import type {
  AdminAlertSettings,
  AdminNotificationRecord,
  AfterSalesMedia,
  AfterSalesRequest,
  OrderAddress,
  OrderRecord,
} from "@/lib/account";
import { isDamageClaimReason, orderTrackingUrl } from "@/lib/account";
import { formatPrice } from "@/lib/currency";
import { hydrateSignedMediaUrls } from "@/lib/after-sales-media.server";

type StoreData = {
  orders: OrderRecord[];
  notifications: AdminNotificationRecord[];
  alertSettings: AdminAlertSettings;
};

export type OrderNotificationEvent =
  | "order.created"
  | "order.accepted"
  | "order.dispatched"
  | "order.cancelled"
  | "after_sales.requested"
  | "after_sales.accepted"
  | "after_sales.declined";

export type NotificationDispatchResult = {
  adminChannels: string[];
  customerChannels: string[];
  webhookSent: boolean;
  emailProvider: "resend" | "webhook" | "none";
  whatsappProvider: "cloud_api" | "webhook" | "none";
  webhookError?: string;
};

const STORE_DIR = path.join(process.cwd(), ".data");
const STORE_PATH = path.join(STORE_DIR, "layerloop-store.json");

function defaultAlertSettings(): AdminAlertSettings {
  return {
    notify_email: process.env["ADMIN_NOTIFY_EMAIL"]?.trim() || "rjdurg9@gmail.com",
    notify_whatsapp: (process.env["ADMIN_NOTIFY_WHATSAPP"] ?? "").replace(/\D/g, ""),
    webhook_url: process.env["ORDER_WEBHOOK_URL"]?.trim() || "",
    email_on: true,
    whatsapp_on: true,
    updated_at: new Date().toISOString(),
  };
}

let memoryStore: StoreData | null = null;

function readStore(): StoreData {
  if (memoryStore) return memoryStore;
  if (!process.env["VITEST"]) {
    try {
      if (fs.existsSync(STORE_PATH)) {
        const parsed = JSON.parse(fs.readFileSync(STORE_PATH, "utf8")) as Partial<StoreData>;
        memoryStore = {
          orders: Array.isArray(parsed.orders) ? parsed.orders : [],
          notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
          alertSettings: parsed.alertSettings
            ? { ...defaultAlertSettings(), ...parsed.alertSettings }
            : defaultAlertSettings(),
        };
        return memoryStore;
      }
    } catch (err) {
      console.warn("[orders.server] Could not read persisted store:", err);
    }
  }
  memoryStore = {
    orders: [],
    notifications: [],
    alertSettings: defaultAlertSettings(),
  };
  return memoryStore;
}

function writeStore(next: StoreData) {
  memoryStore = next;
  if (process.env["VITEST"]) return;
  try {
    fs.mkdirSync(STORE_DIR, { recursive: true });
    const tmp = `${STORE_PATH}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(next, null, 2), "utf8");
    fs.renameSync(tmp, STORE_PATH);
  } catch (err) {
    console.warn("[orders.server] Could not write persisted store:", err);
  }
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function isPrivateOrReservedIp(ip: string): boolean {
  const normalized = ip.toLowerCase().trim();
  if (normalized === "::1" || normalized === "::" || normalized.startsWith("fc") || normalized.startsWith("fd") || normalized.startsWith("fe80:")) {
    return true;
  }
  const v4 = normalized.startsWith("::ffff:") ? normalized.slice(7) : normalized;
  if (net.isIPv4(v4)) {
    const parts = v4.split(".").map(Number);
    const [a = -1, b = -1] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
  }
  return false;
}

/** Strict SSRF validation for admin-supplied webhook URLs. */
export async function validateSafeWebhookUrl(raw: string): Promise<URL | null> {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    throw new Error("Enter a valid https:// webhook URL.");
  }
  if (url.protocol !== "https:") {
    throw new Error("Webhook URL must start with https://");
  }
  if (url.username || url.password) {
    throw new Error("Webhook URL must not contain embedded credentials.");
  }
  const host = url.hostname.toLowerCase();
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host === "metadata.google.internal"
  ) {
    throw new Error("Webhook URL cannot target a local or private host.");
  }
  if (net.isIP(host) && isPrivateOrReservedIp(host)) {
    throw new Error("Webhook URL cannot target a private IP address.");
  }
  try {
    const records = await lookup(host, { all: true });
    if (records.some((r) => isPrivateOrReservedIp(r.address))) {
      throw new Error("Webhook URL resolves to a private IP address.");
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes("private IP")) throw err;
    // Allow temporary DNS failure at save time only if host looks public; send time still checks.
  }
  return url;
}

function formatAddressLines(addr: OrderAddress | null): string {
  if (!addr) return "Not provided";
  return [
    addr.name,
    addr.phone ? `Tel: ${addr.phone}` : "",
    addr.line1,
    addr.line2,
    `${addr.city}, ${addr.state} ${addr.pin}`,
    addr.gstin ? `GSTIN: ${addr.gstin}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

function formatOrderItemsSummary(order: OrderRecord): string {
  return order.items
    .map((item) => {
      const specs = [
        item.colour ? `Colour: ${item.colour}` : "",
        item.variant ? `Size/Option: ${item.variant}` : "",
        item.engraving?.text ? `Engraving: "${item.engraving.text}"` : "",
      ]
        .filter(Boolean)
        .join(", ");
      return `${item.name}${specs ? ` (${specs})` : ""} × ${item.qty} — ${formatPrice(item.price * item.qty)}`;
    })
    .join("\n");
}

function buildHtmlEmail(order: OrderRecord, heading: string, intro: string): string {
  const shippingText = formatAddressLines(order.address);
  const billingText = order.billing_same_as_shipping
    ? "Same as shipping address"
    : formatAddressLines(order.billing_address);
  const htmlItems = order.items
    .map((item) => {
      const badges = [
        item.colour ? `Colour: ${escapeHtml(item.colour)}` : "",
        item.variant ? `Option/Size: ${escapeHtml(item.variant)}` : "",
        item.engraving?.text
          ? `Engraving: "${escapeHtml(item.engraving.text)}"${item.engraving.remarks ? ` (${escapeHtml(item.engraving.remarks)})` : ""}`
          : "",
      ]
        .filter(Boolean)
        .join(" · ");
      return `<tr>
        <td style="padding:8px 0;border-bottom:1px solid #e5e5e5;">
          <strong>${escapeHtml(item.name)}</strong> × ${item.qty}
          ${badges ? `<div style="font-size:12px;color:#555;">${badges}</div>` : ""}
        </td>
        <td style="padding:8px 0;border-bottom:1px solid #e5e5e5;text-align:right;white-space:nowrap;">
          ${escapeHtml(formatPrice(item.price * item.qty))}
        </td>
      </tr>`;
    })
    .join("");

  const trackingUrl = orderTrackingUrl(order.awb);
  const trackingHtml =
    order.courier || order.awb
      ? `<div style="margin:12px 0;padding:12px;border:1px solid #e5e5e5;border-radius:8px;font-size:13px;">
          <strong>Shipment Tracking</strong><br/>
          Courier: ${escapeHtml(order.courier?.trim() || "Assigned partner")}${order.awb ? ` · AWB: <span style="font-family:monospace;">${escapeHtml(order.awb.trim())}</span>` : ""}
          ${trackingUrl ? `<div style="margin-top:6px;"><a href="${escapeHtml(trackingUrl)}" style="color:#141414;font-weight:600;">Track shipment →</a></div>` : ""}
        </div>`
      : "";

  return `
    <div style="font-family:system-ui,-apple-system,sans-serif;max-width:600px;margin:0 auto;color:#141414;padding:16px;">
      <p style="font-size:11px;letter-spacing:0.18em;text-transform:uppercase;color:#666;margin:0;">LAYER &amp; LOOP</p>
      <h2 style="margin:6px 0 4px;">${escapeHtml(heading)}</h2>
      <p style="color:#444;margin:0 0 12px;font-size:14px;">${escapeHtml(intro)}</p>
      <p style="color:#555;margin:0 0 8px;font-size:13px;">
        <strong>Order:</strong> #${escapeHtml(order.number)} ·
        <strong>Total:</strong> ${escapeHtml(formatPrice(order.total))} ·
        <strong>Payment:</strong> ${escapeHtml(order.payment_label ?? "—")} (${escapeHtml(order.payment_status)})
      </p>
      ${trackingHtml}
      <table style="width:100%;border-collapse:collapse;margin:14px 0;">${htmlItems}</table>
      <div style="display:flex;gap:24px;margin-top:14px;">
        <div style="flex:1;">
          <h4 style="margin:0 0 6px;font-size:12px;text-transform:uppercase;color:#666;">Shipping Address</h4>
          <pre style="font-family:inherit;margin:0;white-space:pre-wrap;font-size:13px;color:#333;">${escapeHtml(shippingText)}</pre>
        </div>
        <div style="flex:1;">
          <h4 style="margin:0 0 6px;font-size:12px;text-transform:uppercase;color:#666;">Billing Address</h4>
          <pre style="font-family:inherit;margin:0;white-space:pre-wrap;font-size:13px;color:#333;">${escapeHtml(billingText)}</pre>
        </div>
      </div>
    </div>
  `;
}

function activeWebhookUrl(settings: AdminAlertSettings): string {
  return settings.webhook_url?.trim() || process.env["ORDER_WEBHOOK_URL"]?.trim() || "";
}

export function getChannelReadiness() {
  const settings = readStore().alertSettings;
  const resendConfigured = Boolean(process.env["RESEND_API_KEY"]?.trim());
  const whatsappCloudConfigured = Boolean(
    process.env["LOVABLE_API_KEY"]?.trim() && process.env["WHATSAPP_API_KEY"]?.trim(),
  );
  const webhookConfigured = Boolean(activeWebhookUrl(settings));
  return {
    emailConfigured: resendConfigured || webhookConfigured,
    resendConfigured,
    whatsappConfigured: whatsappCloudConfigured || webhookConfigured,
    whatsappCloudConfigured,
    webhookConfigured,
    webhookSource: settings.webhook_url?.trim()
      ? "settings"
      : process.env["ORDER_WEBHOOK_URL"]?.trim()
        ? "env"
        : "none",
  };
}

async function sendViaResend(params: {
  to: string;
  subject: string;
  text: string;
  html: string;
}): Promise<boolean> {
  const resendKey = process.env["RESEND_API_KEY"]?.trim();
  if (!resendKey || !params.to.trim()) return false;
  const fromEmail =
    process.env["RESEND_FROM_EMAIL"]?.trim() || "Layer & Loop <orders@resend.dev>";
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [params.to.trim()],
        subject: params.subject,
        text: params.text,
        html: params.html,
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      console.error(`[orders.server] Resend email failed [${res.status}]`);
      return false;
    }
    return true;
  } catch (err) {
    console.error("[orders.server] Resend email error:", err);
    return false;
  }
}

async function sendViaWhatsappCloud(toPhone: string, body: string): Promise<boolean> {
  const digits = toPhone.replace(/\D/g, "");
  const lovableKey = process.env["LOVABLE_API_KEY"]?.trim();
  const waKey = process.env["WHATSAPP_API_KEY"]?.trim();
  if (!lovableKey || !waKey || digits.length < 10) return false;
  try {
    const res = await fetch("https://connector-gateway.lovable.dev/whatsapp/messages", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${lovableKey}`,
        "X-Connection-Api-Key": waKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: digits.length === 10 ? `91${digits}` : digits,
        type: "text",
        text: { body },
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      console.error(`[orders.server] WhatsApp Cloud send failed [${res.status}]`);
      return false;
    }
    return true;
  } catch (err) {
    console.error("[orders.server] WhatsApp Cloud error:", err);
    return false;
  }
}

function buildEventCopy(
  event: OrderNotificationEvent,
  order: OrderRecord,
): {
  adminSubject: string;
  adminHeading: string;
  adminIntro: string;
  customerSubject: string;
  customerHeading: string;
  customerIntro: string;
} {
  const num = order.number;
  switch (event) {
    case "order.accepted":
      return {
        adminSubject: `Order #${num} accepted`,
        adminHeading: `Order #${num} accepted`,
        adminIntro: `You accepted ${order.customer_name}'s order.`,
        customerSubject: `Your Layer & Loop order #${num} has been accepted`,
        customerHeading: "Your order is accepted!",
        customerIntro:
          "Good news — our studio has accepted your order and queued it for 3D printing and quality check.",
      };
    case "order.dispatched": {
      const trackingUrl = orderTrackingUrl(order.awb);
      const courierLabel = order.courier?.trim() || "Courier partner";
      const trackingParts = [
        `Courier: ${courierLabel}`,
        order.awb ? `AWB: ${order.awb.trim()}` : "",
        trackingUrl ? `Track: ${trackingUrl}` : "",
      ]
        .filter(Boolean)
        .join(" · ");
      return {
        adminSubject: `Order #${num} dispatched${order.awb ? ` (AWB ${order.awb})` : ""}`,
        adminHeading: `Order #${num} dispatched`,
        adminIntro: `Marked dispatched for ${order.customer_name}. ${trackingParts}`,
        customerSubject: `Your Layer & Loop order #${num} has been dispatched${order.awb ? ` — AWB ${order.awb}` : ""}`,
        customerHeading: "Your order is on its way!",
        customerIntro: trackingParts
          ? `Your parcel has been handed to our delivery partner. ${trackingParts}`
          : "Your parcel has been dispatched and is on its way to you.",
      };
    }
    case "order.cancelled":
      return {
        adminSubject: `Order #${num} cancelled (${order.cancellation?.cancelled_by ?? "update"})`,
        adminHeading: `Order #${num} cancelled`,
        adminIntro: `Reason: ${order.cancellation?.reason ?? "Cancelled"}${order.cancellation?.comment ? ` — ${order.cancellation.comment}` : ""}`,
        customerSubject: `Your Layer & Loop order #${num} was cancelled`,
        customerHeading: "Order cancelled",
        customerIntro: `Your order #${num} has been cancelled.${order.cancellation?.reason ? ` Reason: ${order.cancellation.reason}.` : ""}${order.cancellation?.comment ? ` Note: ${order.cancellation.comment}` : ""}`,
      };
    case "after_sales.requested": {
      const kindLabel = order.after_sales_request?.kind === "replace" ? "Replacement" : "Return";
      return {
        adminSubject: `${kindLabel} request on Order #${num}`,
        adminHeading: `${kindLabel} request received`,
        adminIntro: `${order.customer_name} requested a ${kindLabel.toLowerCase()} for #${num}: ${order.after_sales_request?.reason ?? ""}. Comment: ${order.after_sales_request?.comment ?? ""}`,
        customerSubject: `We received your ${kindLabel.toLowerCase()} request for #${num}`,
        customerHeading: `${kindLabel} request received`,
        customerIntro:
          "Our team is reviewing your unboxing photos/video and comments. We will notify you once it is accepted or declined.",
      };
    }
    case "after_sales.accepted": {
      const kindLabel = order.after_sales_request?.kind === "replace" ? "Replacement" : "Return";
      return {
        adminSubject: `${kindLabel} accepted for Order #${num}`,
        adminHeading: `${kindLabel} accepted`,
        adminIntro: `${kindLabel} request accepted for #${num}.`,
        customerSubject: `${kindLabel} accepted for Layer & Loop order #${num}`,
        customerHeading: `Your ${kindLabel.toLowerCase()} request was accepted`,
        customerIntro: order.after_sales_request?.admin_note
          ? `Studio note: ${order.after_sales_request.admin_note}`
          : "Our team has approved your request and will coordinate the next steps shortly.",
      };
    }
    case "after_sales.declined": {
      const kindLabel = order.after_sales_request?.kind === "replace" ? "Replacement" : "Return";
      return {
        adminSubject: `${kindLabel} declined for Order #${num}`,
        adminHeading: `${kindLabel} declined`,
        adminIntro: `${kindLabel} request declined for #${num}.`,
        customerSubject: `Update on your ${kindLabel.toLowerCase()} request for #${num}`,
        customerHeading: `Your ${kindLabel.toLowerCase()} request was declined`,
        customerIntro: order.after_sales_request?.admin_note
          ? `Studio note: ${order.after_sales_request.admin_note}`
          : "After reviewing your unboxing proof, our team could not approve this request. Reply or contact support if you have questions.",
      };
    }
    case "order.created":
    default:
      return {
        adminSubject: `New Layer & Loop order #${num} — ${formatPrice(order.total)}`,
        adminHeading: `New order #${num}`,
        adminIntro: `${order.customer_name} · ${order.customer_phone} · ${order.customer_email}`,
        customerSubject: `Order received — Layer & Loop #${num}`,
        customerHeading: "Thank you for your order!",
        customerIntro:
          "We received your order and will accept and confirm it shortly. You can track acceptance, invoice, and delivery status anytime under My Orders.",
      };
  }
}

export async function dispatchOrderNotifications(
  event: OrderNotificationEvent,
  order: OrderRecord,
  settings: AdminAlertSettings,
): Promise<NotificationDispatchResult> {
  const adminChannels: string[] = [];
  const customerChannels: string[] = [];
  let webhookSent = false;
  let webhookError: string | undefined;

  const copy = buildEventCopy(event, order);
  const itemSummary = formatOrderItemsSummary(order);
  const shippingText = formatAddressLines(order.address);
  const billingText = order.billing_same_as_shipping
    ? "Same as shipping address"
    : formatAddressLines(order.billing_address);

  const adminPlainBody = [
    `${copy.adminHeading} (#${order.number})`,
    copy.adminIntro,
    `Total: ${formatPrice(order.total)} · Payment: ${order.payment_label ?? "—"} (${order.payment_status})`,
    `Customer: ${order.customer_name} · ${order.customer_phone} · ${order.customer_email}`,
    "",
    "Items:",
    itemSummary,
    "",
    "Shipping Address:",
    shippingText,
    "",
    "Billing Address:",
    billingText,
  ].join("\n");

  const trackingUrl = orderTrackingUrl(order.awb);
  const trackingLines =
    order.courier || order.awb
      ? [
          `Courier: ${order.courier?.trim() || "Assigned partner"}${order.awb ? ` · AWB: ${order.awb.trim()}` : ""}`,
          ...(trackingUrl ? [`Track shipment: ${trackingUrl}`] : []),
          "",
        ]
      : [];

  const customerPlainBody = [
    `${copy.customerHeading}`,
    copy.customerIntro,
    "",
    `Order: #${order.number}`,
    `Total: ${formatPrice(order.total)} · Payment: ${order.payment_label ?? "—"}`,
    ...trackingLines,
    "",
    "Items:",
    itemSummary,
    "",
    "Shipping Address:",
    shippingText,
    "",
    "Questions? Reply to this email or contact Layer & Loop support.",
  ].join("\n");

  const adminHtml = buildHtmlEmail(order, copy.adminHeading, copy.adminIntro);
  const customerHtml = buildHtmlEmail(order, copy.customerHeading, copy.customerIntro);

  const hasResend = Boolean(process.env["RESEND_API_KEY"]?.trim());
  const hasWaCloud = Boolean(
    process.env["LOVABLE_API_KEY"]?.trim() && process.env["WHATSAPP_API_KEY"]?.trim(),
  );

  // 1) Admin WhatsApp (Cloud API)
  const notifyAdmin =
    event === "order.created" || event === "order.cancelled" || event === "after_sales.requested";
  if (notifyAdmin && settings.whatsapp_on && settings.notify_whatsapp && hasWaCloud) {
    if (await sendViaWhatsappCloud(settings.notify_whatsapp, adminPlainBody)) {
      adminChannels.push("whatsapp");
    }
  }

  // 2) Customer WhatsApp (Cloud API) — always attempt on order updates when opted in
  const notifyCustomerWa = Boolean(order.customer_phone && (order.whatsapp_opt_in || event !== "order.created"));
  if (notifyCustomerWa && hasWaCloud) {
    if (await sendViaWhatsappCloud(order.customer_phone, customerPlainBody)) {
      customerChannels.push("whatsapp");
    }
  }

  // 3) Admin Email (Resend)
  if (notifyAdmin && settings.email_on && settings.notify_email && hasResend) {
    if (
      await sendViaResend({
        to: settings.notify_email,
        subject: copy.adminSubject,
        text: adminPlainBody,
        html: adminHtml,
      })
    ) {
      adminChannels.push("email");
    }
  }

  // 4) Customer Email (Resend) — ALWAYS attempt for customer order confirmations & updates
  if (order.customer_email && hasResend) {
    if (
      await sendViaResend({
        to: order.customer_email,
        subject: copy.customerSubject,
        text: customerPlainBody,
        html: customerHtml,
      })
    ) {
      customerChannels.push("email");
    }
  }

  // 5) Webhook (supports Google Apps Script free Gmail, Zapier, Make.com, n8n, Slack, Discord, WhatsApp gateways)
  const rawWebhook = activeWebhookUrl(settings);
  if (rawWebhook) {
    try {
      const safeUrl = await validateSafeWebhookUrl(rawWebhook);
      if (safeUrl) {
        const res = await fetch(safeUrl.toString(), {
          method: "POST",
          redirect: "error",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            event,
            brand: "Layer & Loop",
            adminEmail: settings.email_on ? settings.notify_email : "",
            adminWhatsapp: settings.whatsapp_on ? settings.notify_whatsapp : "",
            customerEmail: order.customer_email,
            customerPhone: order.customer_phone,
            customerWhatsappOptIn: order.whatsapp_opt_in,
            notifyAdmin,
            email: {
              admin: {
                to: settings.email_on ? settings.notify_email : "",
                subject: copy.adminSubject,
                text: adminPlainBody,
                html: adminHtml,
              },
              customer: {
                to: order.customer_email,
                subject: copy.customerSubject,
                text: customerPlainBody,
                html: customerHtml,
              },
            },
            whatsapp: {
              admin: {
                to: settings.whatsapp_on ? settings.notify_whatsapp : "",
                text: adminPlainBody,
              },
              customer: {
                to: order.customer_phone,
                text: customerPlainBody,
              },
            },
            order,
          }),
          signal: AbortSignal.timeout(8000),
        });
        if (res.ok) {
          webhookSent = true;
          if (notifyAdmin) adminChannels.push("webhook");
          if (order.customer_email && !customerChannels.includes("email")) {
            customerChannels.push("email_webhook");
          }
          if (notifyCustomerWa && !customerChannels.includes("whatsapp")) {
            customerChannels.push("whatsapp_webhook");
          }
        } else {
          webhookError = `Webhook returned HTTP ${res.status}`;
          console.error(`[orders.server] Webhook alert failed [${res.status}]`);
        }
      }
    } catch (err) {
      webhookError = err instanceof Error ? err.message : "Webhook delivery failed";
      console.error("[orders.server] Webhook error:", err);
    }
  }

  return {
    adminChannels,
    customerChannels,
    webhookSent,
    emailProvider: hasResend ? "resend" : webhookSent ? "webhook" : "none",
    whatsappProvider: hasWaCloud ? "cloud_api" : webhookSent ? "webhook" : "none",
    ...(webhookError ? { webhookError } : {}),
  };
}

export async function createServerOrder(input: {
  id?: string;
  number?: string;
  userId?: string;
  email: string;
  shippingAddress: OrderAddress;
  billingSameAsShipping: boolean;
  billingAddress?: OrderAddress;
  paymentMethod: string;
  whatsappOptIn: boolean;
  couponCode?: string;
  subtotal: number;
  discount: number;
  shipping: number;
  total: number;
  items: OrderRecord["items"];
}): Promise<{
  order: OrderRecord;
  notification: AdminNotificationRecord;
  sentChannels: string[];
  customerChannels: string[];
  delivery: NotificationDispatchResult;
}> {
  const store = readStore();
  const now = new Date().toISOString();
  const id = input.id?.trim() || randomUUID();
  const number =
    input.number?.trim() || `LL-${randomUUID().replace(/-/g, "").slice(0, 6).toUpperCase()}`;
  const isCod =
    input.paymentMethod.toLowerCase().includes("cod") ||
    input.paymentMethod.toLowerCase().includes("cash on delivery");
  const billingAddress = input.billingSameAsShipping
    ? { ...input.shippingAddress, label: "Billing" }
    : (input.billingAddress ?? { ...input.shippingAddress, label: "Billing" });

  const order: OrderRecord = {
    id,
    number,
    user_id: input.userId?.trim() || `guest:${input.email.toLowerCase()}`,
    customer_email: input.email.trim(),
    customer_name: input.shippingAddress.name.trim(),
    customer_phone: input.shippingAddress.phone.trim(),
    items: input.items,
    address: input.shippingAddress,
    billing_address: billingAddress,
    billing_same_as_shipping: input.billingSameAsShipping,
    subtotal: input.subtotal,
    discount: input.discount,
    shipping: input.shipping,
    total: input.total,
    coupon_code: input.couponCode?.trim() || null,
    payment_label: input.paymentMethod,
    payment_status: isCod ? "cod_pending" : "awaiting_payment",
    whatsapp_opt_in: input.whatsappOptIn,
    status: "in_production",
    confirmed_at: null,
    courier: null,
    awb: null,
    invoice_url: null,
    note: null,
    cancellation: null,
    after_sales_request: null,
    created_at: now,
    updated_at: now,
    order_events: [{ status: "in_production", note: "Order placed — awaiting store acceptance", created_at: now }],
  };

  const itemPreview = order.items
    .map(
      (i) =>
        `${i.name}${i.colour ? ` (${i.colour})` : ""}${i.variant ? ` [${i.variant}]` : ""} × ${i.qty}`,
    )
    .join(", ");

  const notification: AdminNotificationRecord = {
    id: randomUUID(),
    kind: "order",
    ref_id: order.id,
    order_number: order.number,
    title: `New order #${order.number} · ${order.customer_name} · ${formatPrice(order.total)}`,
    summary: `${itemPreview} · Ship to ${order.address?.city ?? ""} ${order.address?.pin ?? ""} · ${order.payment_label ?? ""}`,
    customer_name: order.customer_name,
    customer_phone: order.customer_phone,
    total: order.total,
    read_at: null,
    sent_at: null,
    created_at: now,
  };

  const delivery = await dispatchOrderNotifications("order.created", order, store.alertSettings);
  if (delivery.adminChannels.length > 0 || delivery.customerChannels.length > 0) {
    notification.sent_at = new Date().toISOString();
  }

  writeStore({
    ...store,
    orders: [order, ...store.orders.filter((o) => o.id !== order.id)],
    notifications: [notification, ...store.notifications],
  });

  return {
    order: hydrateSignedMediaUrls(order),
    notification,
    sentChannels: delivery.adminChannels,
    customerChannels: delivery.customerChannels,
    delivery,
  };
}

export function listServerOrders(): OrderRecord[] {
  return readStore().orders.map((o) => hydrateSignedMediaUrls(o));
}

export function listServerOrdersForCustomer(uid: string, email: string | null): OrderRecord[] {
  const normEmail = email?.trim().toLowerCase() ?? "";
  return readStore()
    .orders.filter(
      (o) => o.user_id === uid || (normEmail && o.customer_email.toLowerCase() === normEmail),
    )
    .map((o) => hydrateSignedMediaUrls(o));
}

export function getServerOrderById(id: string): OrderRecord | null {
  const found = readStore().orders.find((o) => o.id === id) ?? null;
  return found ? hydrateSignedMediaUrls(found) : null;
}

export async function updateServerOrder(
  id: string,
  patch: Partial<
    Pick<
      OrderRecord,
      "status" | "confirmed_at" | "courier" | "awb" | "invoice_url" | "note" | "payment_status"
    >
  >,
): Promise<OrderRecord | null> {
  const store = readStore();
  const existing = store.orders.find((o) => o.id === id);
  if (!existing) return null;
  const now = new Date().toISOString();
  const events = [...(existing.order_events ?? [])];
  const justAccepted = Boolean(patch.confirmed_at && !existing.confirmed_at);
  const justCancelled = patch.status === "cancelled" && existing.status !== "cancelled";
  const nextStatus = patch.status ?? existing.status;
  const justDispatched =
    (patch.status === "dispatched" && existing.status !== "dispatched") ||
    (nextStatus === "dispatched" && Boolean(patch.awb?.trim() && patch.awb.trim() !== (existing.awb ?? "").trim()));

  if (justAccepted) {
    events.push({ status: "accepted", note: "Order accepted by Layer & Loop", created_at: now });
  }
  if (patch.status && patch.status !== existing.status) {
    const dispatchDetail =
      patch.status === "dispatched" && (patch.courier || patch.awb)
        ? [patch.courier ? `Courier: ${patch.courier}` : "", patch.awb ? `AWB: ${patch.awb}` : ""]
            .filter(Boolean)
            .join(" · ")
        : "";
    events.push({
      status: patch.status,
      note: patch.note?.trim() || dispatchDetail || null,
      created_at: now,
    });
  } else if (justDispatched && patch.awb) {
    events.push({
      status: "dispatched",
      note: `Tracking updated: ${patch.courier ? `${patch.courier} · ` : ""}AWB ${patch.awb}`,
      created_at: now,
    });
  }

  const updated: OrderRecord = {
    ...existing,
    ...patch,
    ...(justCancelled && !existing.cancellation
      ? {
          cancellation: {
            cancelled_by: "admin",
            reason: patch.note?.trim() || "Cancelled by studio",
            comment: "",
            cancelled_at: now,
          },
        }
      : {}),
    updated_at: now,
    order_events: events,
  };

  writeStore({
    ...store,
    orders: store.orders.map((o) => (o.id === id ? updated : o)),
  });

  if (justAccepted) {
    void dispatchOrderNotifications("order.accepted", updated, store.alertSettings);
  }
  if (justCancelled) {
    void dispatchOrderNotifications("order.cancelled", updated, store.alertSettings);
  } else if (justDispatched) {
    void dispatchOrderNotifications("order.dispatched", updated, store.alertSettings);
  }

  return hydrateSignedMediaUrls(updated);
}

export async function cancelServerOrder(input: {
  id: string;
  cancelledBy: "customer" | "admin";
  reason: string;
  comment?: string;
}): Promise<OrderRecord | null> {
  const store = readStore();
  const existing = store.orders.find((o) => o.id === input.id);
  if (!existing) return null;
  if (
    input.cancelledBy === "customer" &&
    existing.status !== "in_production" &&
    existing.status !== "quality_check"
  ) {
    throw new Error("This order has already been dispatched and cannot be cancelled.");
  }

  const now = new Date().toISOString();
  const comment = input.comment?.trim() ?? "";
  const updated: OrderRecord = {
    ...existing,
    status: "cancelled",
    cancellation: {
      cancelled_by: input.cancelledBy,
      reason: input.reason.trim(),
      comment,
      cancelled_at: now,
    },
    updated_at: now,
    order_events: [
      ...(existing.order_events ?? []),
      {
        status: "cancelled",
        note: `Cancelled by ${input.cancelledBy}: ${input.reason}${comment ? ` — ${comment}` : ""}`,
        created_at: now,
      },
    ],
  };

  const notification: AdminNotificationRecord = {
    id: randomUUID(),
    kind: "cancel",
    ref_id: updated.id,
    order_number: updated.number,
    title: `Order #${updated.number} cancelled by ${input.cancelledBy}`,
    summary: `${updated.customer_name} · Reason: ${input.reason}${comment ? ` — ${comment}` : ""}`,
    customer_name: updated.customer_name,
    customer_phone: updated.customer_phone,
    total: updated.total,
    read_at: null,
    sent_at: null,
    created_at: now,
  };

  writeStore({
    ...store,
    orders: store.orders.map((o) => (o.id === input.id ? updated : o)),
    notifications: [notification, ...store.notifications],
  });

  await dispatchOrderNotifications("order.cancelled", updated, store.alertSettings);
  return hydrateSignedMediaUrls(updated);
}

export async function submitServerAfterSalesRequest(input: {
  orderId: string;
  kind: "return" | "replace";
  reason: string;
  comment: string;
  item_names: string[];
  media: AfterSalesMedia[];
}): Promise<OrderRecord | null> {
  const store = readStore();
  const existing = store.orders.find((o) => o.id === input.orderId);
  if (!existing) return null;
  if (existing.status !== "delivered") {
    throw new Error("Return or replacement requests are available once an order is delivered.");
  }
  if (
    existing.after_sales_request?.status === "pending" ||
    existing.after_sales_request?.status === "accepted"
  ) {
    throw new Error("A return or replacement request is already active for this order.");
  }
  if (isDamageClaimReason(input.reason) && !input.media.some((m) => m.kind === "video")) {
    throw new Error(
      "At least one unboxing video is required for damage, defect, or missing-parts claims.",
    );
  }

  const now = new Date().toISOString();
  const reqObj: AfterSalesRequest = {
    id: randomUUID(),
    kind: input.kind,
    status: "pending",
    reason: input.reason.trim(),
    comment: input.comment.trim(),
    item_names: input.item_names,
    media: input.media,
    requested_at: now,
    decided_at: null,
    decided_by: null,
    admin_note: null,
  };
  const nextStatus = input.kind === "replace" ? "replacement" : "return_requested";
  const kindLabel = input.kind === "replace" ? "Replacement" : "Return";

  const updated: OrderRecord = {
    ...existing,
    status: nextStatus,
    after_sales_request: reqObj,
    updated_at: now,
    order_events: [
      ...(existing.order_events ?? []),
      {
        status: nextStatus,
        note: `${kindLabel} requested: ${input.reason} (${input.media.length} file${input.media.length === 1 ? "" : "s"} attached)`,
        created_at: now,
      },
    ],
  };

  const notification: AdminNotificationRecord = {
    id: randomUUID(),
    kind: "return",
    ref_id: updated.id,
    order_number: updated.number,
    title: `${kindLabel} request · Order #${updated.number} (${updated.customer_name})`,
    summary: `${input.reason} · ${input.media.length} unboxing file${input.media.length === 1 ? "" : "s"} · “${input.comment.slice(0, 120)}”`,
    customer_name: updated.customer_name,
    customer_phone: updated.customer_phone,
    total: updated.total,
    read_at: null,
    sent_at: null,
    created_at: now,
  };

  writeStore({
    ...store,
    orders: store.orders.map((o) => (o.id === input.orderId ? updated : o)),
    notifications: [notification, ...store.notifications],
  });

  await dispatchOrderNotifications("after_sales.requested", updated, store.alertSettings);
  return hydrateSignedMediaUrls(updated);
}

export async function decideServerAfterSalesRequest(input: {
  orderId: string;
  decision: "accepted" | "declined";
  admin_note?: string;
  decidedBy: string;
}): Promise<OrderRecord | null> {
  const store = readStore();
  const existing = store.orders.find((o) => o.id === input.orderId);
  if (!existing || !existing.after_sales_request) {
    throw new Error("No return or replacement request found for this order.");
  }
  const now = new Date().toISOString();
  const req = existing.after_sales_request;
  const note = input.admin_note?.trim() || null;
  const nextReq: AfterSalesRequest = {
    ...req,
    status: input.decision,
    decided_at: now,
    decided_by: input.decidedBy.slice(0, 120),
    admin_note: note,
  };
  const nextStatus =
    input.decision === "accepted"
      ? req.kind === "replace"
        ? "replaced"
        : "returned"
      : "delivered";
  const kindLabel = req.kind === "replace" ? "Replacement" : "Return";

  const updated: OrderRecord = {
    ...existing,
    status: nextStatus,
    after_sales_request: nextReq,
    note: note ?? existing.note,
    updated_at: now,
    order_events: [
      ...(existing.order_events ?? []),
      {
        status: nextStatus,
        note: `${kindLabel} ${input.decision}${note ? ` — ${note}` : ""}`,
        created_at: now,
      },
    ],
  };

  writeStore({
    ...store,
    orders: store.orders.map((o) => (o.id === input.orderId ? updated : o)),
  });

  await dispatchOrderNotifications(
    input.decision === "accepted" ? "after_sales.accepted" : "after_sales.declined",
    updated,
    store.alertSettings,
  );
  return hydrateSignedMediaUrls(updated);
}

export function listServerNotifications() {
  const store = readStore();
  const notifications = store.notifications.slice(0, 50);
  const unreadCount = store.notifications.filter((n) => !n.read_at).length;
  return {
    notifications,
    unreadCount,
    settings: store.alertSettings,
    channelStatus: getChannelReadiness(),
  };
}

export function markAllServerNotificationsRead() {
  const store = readStore();
  const now = new Date().toISOString();
  writeStore({
    ...store,
    notifications: store.notifications.map((n) => (n.read_at ? n : { ...n, read_at: now })),
  });
  return { ok: true };
}

export async function saveServerAlertSettings(input: {
  notify_email: string;
  notify_whatsapp: string;
  webhook_url: string;
  email_on: boolean;
  whatsapp_on: boolean;
}): Promise<AdminAlertSettings> {
  const cleanWebhook = input.webhook_url.trim();
  if (cleanWebhook) {
    await validateSafeWebhookUrl(cleanWebhook);
  }
  const store = readStore();
  const next: AdminAlertSettings = {
    notify_email: input.notify_email.trim(),
    notify_whatsapp: input.notify_whatsapp.replace(/\D/g, ""),
    webhook_url: cleanWebhook,
    email_on: input.email_on,
    whatsapp_on: input.whatsapp_on,
    updated_at: new Date().toISOString(),
  };
  writeStore({
    ...store,
    alertSettings: next,
  });
  return next;
}

export async function triggerServerTestAlert() {
  const store = readStore();
  const now = new Date().toISOString();
  const testOrder: OrderRecord = {
    id: `test-${randomUUID().slice(0, 8)}`,
    number: `TEST-${Math.floor(1000 + Math.random() * 9000)}`,
    user_id: "test-customer",
    customer_email: store.alertSettings.notify_email || "rjdurg9@gmail.com",
    customer_name: "Test Customer",
    customer_phone: "9876543210",
    items: [
      {
        slug: "stack-lamp",
        name: "Stack Lamp",
        qty: 1,
        price: 3499,
        colour: "Warm Terracotta",
        variant: "Large (32 cm)",
        engraving: { text: "A & R", remarks: "Clean serif" },
      },
    ],
    address: {
      label: "Delivery",
      name: "Test Customer",
      phone: "9876543210",
      line1: "14 Indiranagar 100ft Rd",
      line2: "Near Metro",
      city: "Bengaluru",
      state: "Karnataka",
      pin: "560038",
    },
    billing_address: {
      label: "Billing",
      name: "Test Customer",
      phone: "9876543210",
      line1: "14 Indiranagar 100ft Rd",
      line2: "Near Metro",
      city: "Bengaluru",
      state: "Karnataka",
      pin: "560038",
    },
    billing_same_as_shipping: true,
    subtotal: 3499,
    discount: 0,
    shipping: 0,
    total: 3499,
    coupon_code: null,
    payment_label: "Cash on delivery (COD)",
    payment_status: "cod_pending",
    whatsapp_opt_in: true,
    status: "in_production",
    confirmed_at: null,
    courier: null,
    awb: null,
    invoice_url: null,
    note: "Test notification",
    created_at: now,
    updated_at: now,
  };

  const delivery = await dispatchOrderNotifications("order.created", testOrder, store.alertSettings);
  const sentChannels = delivery.adminChannels;
  const notification: AdminNotificationRecord = {
    id: randomUUID(),
    kind: "order",
    ref_id: testOrder.id,
    order_number: testOrder.number,
    title: `Test Alert #${testOrder.number} · Stack Lamp (Warm Terracotta · Large)`,
    summary:
      "Test notification verifying your in-app alert bell, webhook, and email/WhatsApp setup.",
    customer_name: testOrder.customer_name,
    customer_phone: testOrder.customer_phone,
    total: testOrder.total,
    read_at: null,
    sent_at: sentChannels.length ? now : null,
    created_at: now,
  };

  writeStore({
    ...store,
    notifications: [notification, ...store.notifications],
  });

  return {
    notification,
    sentChannels,
    customerChannels: delivery.customerChannels,
    webhookError: delivery.webhookError,
    channelStatus: getChannelReadiness(),
  };
}
