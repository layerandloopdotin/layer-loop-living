import "@tanstack/react-start/server-only";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type {
  AdminAlertSettings,
  AdminNotificationRecord,
  OrderAddress,
  OrderRecord,
} from "@/lib/account";
import { formatPrice } from "@/lib/currency";

type StoreData = {
  orders: OrderRecord[];
  notifications: AdminNotificationRecord[];
  alertSettings: AdminAlertSettings;
};

const STORE_DIR = path.join(process.cwd(), ".data");
const STORE_PATH = path.join(STORE_DIR, "layerloop-store.json");

function defaultAlertSettings(): AdminAlertSettings {
  return {
    notify_email: process.env["ADMIN_NOTIFY_EMAIL"]?.trim() || "rjdurg9@gmail.com",
    notify_whatsapp: (process.env["ADMIN_NOTIFY_WHATSAPP"] ?? "").replace(/\D/g, ""),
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

function formatAddressLines(addr: OrderAddress | null): string {
  if (!addr) return "Not provided";
  const parts = [
    addr.name,
    addr.phone ? `Tel: ${addr.phone}` : "",
    addr.line1,
    addr.line2,
    `${addr.city}, ${addr.state} ${addr.pin}`,
    addr.gstin ? `GSTIN: ${addr.gstin}` : "",
  ].filter(Boolean);
  return parts.join("\n");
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

export function getChannelReadiness() {
  return {
    emailConfigured: Boolean(process.env["RESEND_API_KEY"]?.trim()),
    whatsappConfigured: Boolean(
      process.env["LOVABLE_API_KEY"]?.trim() && process.env["WHATSAPP_API_KEY"]?.trim(),
    ),
    webhookConfigured: Boolean(process.env["ORDER_WEBHOOK_URL"]?.trim()),
  };
}

export async function dispatchExternalAdminAlerts(order: OrderRecord, settings: AdminAlertSettings) {
  const results: string[] = [];
  const itemSummary = formatOrderItemsSummary(order);
  const shippingText = formatAddressLines(order.address);
  const billingText = order.billing_same_as_shipping
    ? "Same as shipping address"
    : formatAddressLines(order.billing_address);

  const plainBody = [
    `New Layer & Loop Order #${order.number}`,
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

  const whatsappTo = settings.notify_whatsapp.replace(/\D/g, "");
  const lovableKey = process.env["LOVABLE_API_KEY"]?.trim();
  const waKey = process.env["WHATSAPP_API_KEY"]?.trim();
  if (settings.whatsapp_on && whatsappTo.length >= 10 && lovableKey && waKey) {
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
          to: whatsappTo.length === 10 ? `91${whatsappTo}` : whatsappTo,
          type: "text",
          text: { body: plainBody },
        }),
      });
      if (res.ok) results.push("whatsapp");
      else console.error(`[orders.server] WhatsApp alert failed [${res.status}]`);
    } catch (err) {
      console.error("[orders.server] WhatsApp alert error:", err);
    }
  }

  const resendKey = process.env["RESEND_API_KEY"]?.trim();
  const emailTo = settings.notify_email.trim();
  if (settings.email_on && emailTo && resendKey) {
    const fromEmail =
      process.env["RESEND_FROM_EMAIL"]?.trim() || "Layer & Loop <orders@resend.dev>";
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

    const html = `
      <div style="font-family:system-ui,-apple-system,sans-serif;max-width:600px;margin:0 auto;color:#141414;">
        <h2 style="margin-bottom:4px;">New order #${escapeHtml(order.number)}</h2>
        <p style="color:#555;margin-top:0;">
          ${escapeHtml(order.customer_name)} · ${escapeHtml(order.customer_phone)} · ${escapeHtml(order.customer_email)}
        </p>
        <p style="font-size:14px;">
          <strong>Total:</strong> ${escapeHtml(formatPrice(order.total))}<br/>
          <strong>Payment:</strong> ${escapeHtml(order.payment_label ?? "—")} (${escapeHtml(order.payment_status)})
        </p>
        <table style="width:100%;border-collapse:collapse;margin:16px 0;">${htmlItems}</table>
        <div style="display:flex;gap:24px;margin-top:16px;">
          <div>
            <h4 style="margin:0 0 6px;">Shipping Address</h4>
            <pre style="font-family:inherit;margin:0;white-space:pre-wrap;font-size:13px;color:#333;">${escapeHtml(shippingText)}</pre>
          </div>
          <div>
            <h4 style="margin:0 0 6px;">Billing Address</h4>
            <pre style="font-family:inherit;margin:0;white-space:pre-wrap;font-size:13px;color:#333;">${escapeHtml(billingText)}</pre>
          </div>
        </div>
      </div>
    `;

    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: fromEmail,
          to: [emailTo],
          subject: `New Layer & Loop order #${order.number} — ${formatPrice(order.total)}`,
          text: plainBody,
          html,
        }),
      });
      if (res.ok) results.push("email");
      else console.error(`[orders.server] Resend email alert failed [${res.status}]`);
    } catch (err) {
      console.error("[orders.server] Resend email error:", err);
    }
  }

  const webhookUrl = process.env["ORDER_WEBHOOK_URL"]?.trim();
  if (webhookUrl) {
    try {
      const res = await fetch(webhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ event: "order.created", order }),
      });
      if (res.ok) results.push("webhook");
      else console.error(`[orders.server] Webhook alert failed [${res.status}]`);
    } catch (err) {
      console.error("[orders.server] Webhook error:", err);
    }
  }

  return results;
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
}> {
  const store = readStore();
  const now = new Date().toISOString();
  const id = input.id?.trim() || randomUUID();
  const number =
    input.number?.trim() || `LL-${randomUUID().replace(/-/g, "").slice(0, 6).toUpperCase()}`;
  const isCod = input.paymentMethod.toLowerCase().includes("cod") ||
    input.paymentMethod.toLowerCase().includes("cash on delivery");
  const billingAddress = input.billingSameAsShipping
    ? { ...input.shippingAddress, label: "Billing" }
    : input.billingAddress ?? { ...input.shippingAddress, label: "Billing" };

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
    created_at: now,
    updated_at: now,
    order_events: [{ status: "in_production", note: "Order placed", created_at: now }],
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

  const sentChannels = await dispatchExternalAdminAlerts(order, store.alertSettings);
  if (sentChannels.length > 0) {
    notification.sent_at = new Date().toISOString();
  }

  writeStore({
    ...store,
    orders: [order, ...store.orders.filter((o) => o.id !== order.id)],
    notifications: [notification, ...store.notifications],
  });

  return { order, notification, sentChannels };
}

export function listServerOrders(): OrderRecord[] {
  return readStore().orders;
}

export function listServerOrdersForCustomer(uid: string, email: string | null): OrderRecord[] {
  const normEmail = email?.trim().toLowerCase() ?? "";
  return readStore().orders.filter(
    (o) => o.user_id === uid || (normEmail && o.customer_email.toLowerCase() === normEmail),
  );
}

export function getServerOrderById(id: string): OrderRecord | null {
  return readStore().orders.find((o) => o.id === id) ?? null;
}

export function updateServerOrder(
  id: string,
  patch: Partial<
    Pick<
      OrderRecord,
      "status" | "confirmed_at" | "courier" | "awb" | "invoice_url" | "note" | "payment_status"
    >
  >,
): OrderRecord | null {
  const store = readStore();
  const existing = store.orders.find((o) => o.id === id);
  if (!existing) return null;
  const now = new Date().toISOString();
  const events = [...(existing.order_events ?? [])];
  if (patch.status && patch.status !== existing.status) {
    events.push({ status: patch.status, note: patch.note ?? null, created_at: now });
  }
  const updated: OrderRecord = {
    ...existing,
    ...patch,
    updated_at: now,
    order_events: events,
  };
  writeStore({
    ...store,
    orders: store.orders.map((o) => (o.id === id ? updated : o)),
  });
  return updated;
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

export function saveServerAlertSettings(input: {
  notify_email: string;
  notify_whatsapp: string;
  email_on: boolean;
  whatsapp_on: boolean;
}): AdminAlertSettings {
  const store = readStore();
  const next: AdminAlertSettings = {
    notify_email: input.notify_email.trim(),
    notify_whatsapp: input.notify_whatsapp.replace(/\D/g, ""),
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

  const sentChannels = await dispatchExternalAdminAlerts(testOrder, store.alertSettings);
  const notification: AdminNotificationRecord = {
    id: randomUUID(),
    kind: "order",
    ref_id: testOrder.id,
    order_number: testOrder.number,
    title: `Test Alert #${testOrder.number} · Stack Lamp (Warm Terracotta · Large)`,
    summary: "Test notification verifying your in-app alert bell and configured external channels.",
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

  return { notification, sentChannels, channelStatus: getChannelReadiness() };
}
