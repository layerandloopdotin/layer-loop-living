// Browser-safe account helpers: avatars, form schemas and order status rules.
import { z } from "zod";

export const AVATARS = ["fox", "cat", "panda", "bunny", "owl", "redpanda", "penguin", "shiba"].map((a) => `asset:avatar-${a}.jpg`);
export const DEFAULT_AVATAR = "asset:avatar-fox.jpg";
export const avatarRef = (ref: string | null | undefined) => (!ref || ref === "asset:avatar-fox" ? DEFAULT_AVATAR : ref);

export const fieldValue = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();

export const phoneSchema = z.string().regex(/^[6-9]\d{9}$/, "Enter a valid 10-digit mobile number");
export const toE164 = (digits: string) => `+91${digits}`;

export const designRequestContactSchema = z.object({
  name: z.string().trim().min(1, "Enter your name").max(100),
  email: z.string().trim().email("Enter a valid email").max(255),
  phone: phoneSchema,
  pin: z.string().regex(/^[1-9]\d{5}$/, "Enter a 6-digit PIN code"),
});

export const profileSchema = z.object({
  full_name: z.string().max(80, "Name is too long"),
  phone: z.string().refine((v) => v === "" || /^[6-9]\d{9}$/.test(v), "Enter a valid 10-digit mobile number"),
  gender: z.enum(["", "female", "male", "non_binary", "prefer_not"]),
});

export const addressSchema = z.object({
  label: z.string().min(1).max(30),
  name: z.string().min(1, "Enter a name").max(80),
  phone: phoneSchema,
  line1: z.string().min(3, "Enter the address").max(160),
  line2: z.string().max(160),
  city: z.string().min(2, "Enter the city").max(60),
  state: z.string().min(2, "Enter the state").max(60),
  pin: z.string().regex(/^[1-9]\d{5}$/, "Enter a 6-digit PIN code"),
});

export const STEPS = ["in_production", "quality_check", "dispatched", "out_for_delivery", "delivered"] as const;
export const STATUS_LABEL: Record<string, string> = {
  in_production: "In production", quality_check: "Quality check", dispatched: "Dispatched",
  out_for_delivery: "Out for delivery", delivered: "Delivered", cancelled: "Cancelled",
  replacement: "Replacement requested", replaced: "Replaced", return_requested: "Return requested", returned: "Returned",
};
export const ALL_STATUSES = Object.keys(STATUS_LABEL);

export type OrderTab = "all" | "live" | "cancelled" | "replaced" | "returns";
export const ORDER_TABS: { id: OrderTab; label: string }[] = [
  { id: "all", label: "All" }, { id: "live", label: "Live" }, { id: "cancelled", label: "Cancelled" },
  { id: "replaced", label: "Replaced" }, { id: "returns", label: "Returns" },
];

export function tabOf(status: string): Exclude<OrderTab, "all"> | "done" {
  if (["in_production", "quality_check", "dispatched", "out_for_delivery"].includes(status)) return "live";
  if (status === "cancelled") return "cancelled";
  if (status === "replacement" || status === "replaced") return "replaced";
  if (status === "return_requested" || status === "returned") return "returns";
  return "done";
}
export const inTab = (status: string, tab: OrderTab) => tab === "all" || tabOf(status) === tab;

/** Index of the furthest completed step on the production → delivery timeline (-1 when off-track). */
export const stepIndex = (status: string) => (STEPS as readonly string[]).indexOf(status);

export const CANCEL_REASONS = [
  "Changed my mind",
  "Ordered wrong colour or size",
  "Delivery taking too long",
  "Found a better alternative",
  "Need to update shipping address",
  "Other",
] as const;

export const AFTER_SALES_REASONS = [
  "Damaged during transit",
  "Wrong item, colour, or size received",
  "Print defect or surface flaw",
  "Missing parts or accessories",
  "Quality not as expected",
  "Other",
] as const;

export type OrderCancellation = {
  cancelled_by: "customer" | "admin";
  reason: string;
  comment: string;
  cancelled_at: string;
};

export type AfterSalesMedia = {
  id: string;
  file_name: string;
  url: string;
  name: string;
  kind: "image" | "video";
  mime_type: string;
  size_bytes: number;
};

export type AfterSalesRequest = {
  id: string;
  kind: "return" | "replace";
  status: "pending" | "accepted" | "declined";
  reason: string;
  comment: string;
  item_names: string[];
  media: AfterSalesMedia[];
  requested_at: string;
  decided_at: string | null;
  decided_by: string | null;
  admin_note: string | null;
};

export type OrderEngraving = {
  text: string;
  remarks?: string;
};

export type OrderItem = {
  slug: string;
  name: string;
  qty: number;
  price: number;
  colour?: string;
  variant?: string;
  engraving?: OrderEngraving;
  image?: string;
};

export type OrderAddress = {
  label?: string;
  name: string;
  phone: string;
  line1: string;
  line2: string;
  city: string;
  state: string;
  pin: string;
  gstin?: string;
};

export type OrderEvent = {
  status: string;
  note: string | null;
  created_at: string;
};

export type OrderRecord = {
  id: string;
  number: string;
  user_id: string;
  customer_email: string;
  customer_name: string;
  customer_phone: string;
  items: OrderItem[];
  address: OrderAddress | null;
  billing_address: OrderAddress | null;
  billing_same_as_shipping: boolean;
  subtotal: number;
  discount: number;
  shipping: number;
  total: number;
  coupon_code: string | null;
  payment_label: string | null;
  payment_status: "cod_pending" | "awaiting_payment" | "paid";
  whatsapp_opt_in: boolean;
  status: string;
  confirmed_at: string | null;
  courier: string | null;
  awb: string | null;
  invoice_url: string | null;
  note: string | null;
  cancellation?: OrderCancellation | null;
  after_sales_request?: AfterSalesRequest | null;
  created_at: string;
  updated_at: string;
  order_events?: OrderEvent[];
};

export type AdminNotificationRecord = {
  id: string;
  kind: "order" | "custom" | "return" | "cancel";
  ref_id: string;
  order_number?: string;
  title: string;
  summary?: string;
  customer_name?: string;
  customer_phone?: string;
  total?: number;
  read_at: string | null;
  sent_at: string | null;
  created_at: string;
};

export type AdminAlertSettings = {
  notify_email: string;
  notify_whatsapp: string;
  webhook_url: string;
  email_on: boolean;
  whatsapp_on: boolean;
  updated_at: string;
};

export type AcceptanceState = "accepted" | "pending" | "cancelled";

export function orderAcceptanceState(order: {
  status: string;
  confirmed_at?: string | null;
}): AcceptanceState {
  if (order.status === "cancelled") return "cancelled";
  if (order.confirmed_at) return "accepted";
  return "pending";
}

export function canCustomerCancelOrder(order: { status: string }): boolean {
  return order.status === "in_production" || order.status === "quality_check";
}

export function canCustomerRequestAfterSales(order: {
  status: string;
  after_sales_request?: AfterSalesRequest | null;
}): boolean {
  if (order.after_sales_request?.status === "pending") return false;
  if (order.after_sales_request?.status === "accepted") return false;
  return order.status === "delivered";
}

export const cancelOrderSchema = z.object({
  id: z.string().min(1).max(128),
  reason: z.string().trim().min(2, "Select a reason").max(120),
  comment: z.string().trim().max(500).optional(),
});

export const afterSalesMediaSchema = z.object({
  id: z.string().min(1).max(80),
  file_name: z
    .string()
    .min(1)
    .max(180)
    .regex(/^[a-zA-Z0-9_-]{1,160}\.(jpg|jpeg|png|webp|mp4|webm|mov)$/, "Invalid media filename"),
  url: z.string().min(1).max(500),
  name: z.string().trim().min(1).max(180),
  kind: z.enum(["image", "video"]),
  mime_type: z.string().trim().min(1).max(80),
  size_bytes: z.number().int().positive().max(42 * 1024 * 1024),
});

export const DAMAGE_CLAIM_REASONS = [
  "Damaged during transit",
  "Print defect or surface flaw",
  "Missing parts or accessories",
] as const;

export function isDamageClaimReason(reason: string): boolean {
  return (DAMAGE_CLAIM_REASONS as readonly string[]).includes(reason);
}

export function orderTrackingUrl(awb: string | null | undefined): string | null {
  const clean = awb?.trim();
  if (!clean) return null;
  return `https://shiprocket.co/tracking/${encodeURIComponent(clean)}`;
}

export const afterSalesRequestSchema = z
  .object({
    orderId: z.string().min(1).max(128),
    kind: z.enum(["return", "replace"]),
    reason: z.string().trim().min(2, "Select a reason").max(120),
    comment: z
      .string()
      .trim()
      .min(10, "Please describe the issue (at least 10 characters)")
      .max(1000),
    item_names: z
      .array(z.string().trim().min(1).max(160))
      .min(1, "Select at least one item")
      .max(25),
    media: z
      .array(afterSalesMediaSchema)
      .min(1, "Attach at least one unboxing photo or video")
      .max(6, "Maximum 6 files allowed"),
  })
  .superRefine((data, ctx) => {
    if (isDamageClaimReason(data.reason) && !data.media.some((m) => m.kind === "video")) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["media"],
        message: "At least one unboxing video is required for damage, defect, or missing-parts claims.",
      });
    }
  });

export const decideAfterSalesSchema = z.object({
  orderId: z.string().min(1).max(128),
  decision: z.enum(["accepted", "declined"]),
  admin_note: z.string().trim().max(500).optional(),
});

export const webhookUrlSchema = z
  .string()
  .trim()
  .max(500)
  .refine((val) => {
    if (!val) return true;
    try {
      const u = new URL(val);
      return u.protocol === "https:" && !u.username && !u.password;
    } catch {
      return false;
    }
  }, "Enter a valid https:// webhook URL without embedded credentials");

export const checkoutSubmissionSchema = z.object({
  userId: z.string().max(128).optional(),
  email: z.string().trim().email("Enter a valid email address").max(255),
  shippingAddress: addressSchema,
  billingSameAsShipping: z.boolean(),
  billingAddress: addressSchema.extend({
    gstin: z.string().trim().max(20).optional(),
  }).optional(),
  paymentMethod: z.string().trim().min(1).max(60),
  whatsappOptIn: z.boolean(),
  couponCode: z.string().trim().max(40).optional(),
  subtotal: z.number().nonnegative(),
  discount: z.number().nonnegative(),
  shipping: z.number().nonnegative(),
  total: z.number().nonnegative(),
  items: z
    .array(
      z.object({
        slug: z.string().trim().min(1).max(120),
        name: z.string().trim().min(1).max(160),
        qty: z.number().int().min(1).max(20),
        price: z.number().nonnegative(),
        colour: z.string().trim().max(80).optional(),
        variant: z.string().trim().max(120).optional(),
        engraving: z
          .object({
            text: z.string().trim().min(1).max(60),
            remarks: z.string().trim().max(120).optional(),
          })
          .optional(),
        image: z.string().max(500).optional(),
      }),
    )
    .min(1)
    .max(25),
});

export function buildOrderInvoiceNumber(orderNumber: string): string {
  const clean = orderNumber.replace(/[^a-zA-Z0-9-]/g, "").toUpperCase();
  return clean.startsWith("INV-") ? clean : `INV-${clean}`;
}

export function isShippedStatus(status: string): boolean {
  return ["dispatched", "out_for_delivery", "delivered", "replacement", "replaced", "return_requested", "returned"].includes(status);
}

type ShareOrderInput = {
  number: string;
  customer_name?: string;
  customer_phone?: string;
  customer_email?: string;
  total?: number;
  payment_label?: string | null;
  status?: string;
  confirmed_at?: string | null;
  courier?: string | null;
  awb?: string | null;
  cancellation?: OrderCancellation | null;
  after_sales_request?: AfterSalesRequest | null;
  items?: OrderItem[];
  address?: OrderAddress | null;
};

export function buildOrderShareSubject(order: ShareOrderInput): string {
  const num = order.number;
  if (order.status === "cancelled") return `Layer & Loop — Order #${num} cancelled`;
  if (order.after_sales_request?.status === "accepted") {
    const kind = order.after_sales_request.kind === "replace" ? "Replacement" : "Return";
    return `Layer & Loop — ${kind} accepted for Order #${num}`;
  }
  if (order.after_sales_request?.status === "declined") {
    const kind = order.after_sales_request.kind === "replace" ? "Replacement" : "Return";
    return `Layer & Loop — Update on ${kind.toLowerCase()} for Order #${num}`;
  }
  if (order.status === "dispatched" || order.status === "out_for_delivery") {
    return `Layer & Loop — Order #${num} dispatched${order.awb ? ` (AWB ${order.awb})` : ""}`;
  }
  if (order.status === "delivered") {
    return `Layer & Loop — Order #${num} delivered`;
  }
  if (order.confirmed_at) {
    return `Layer & Loop — Order #${num} accepted`;
  }
  return `Layer & Loop — Order #${num} update`;
}

export function buildPlainOrderShareText(order: ShareOrderInput): string {
  const trackingUrl = orderTrackingUrl(order.awb);
  const greeting = order.customer_name ? `Hi ${order.customer_name},` : "Hello,";
  const lines: string[] = [greeting, ""];

  if (order.status === "cancelled") {
    lines.push(
      `Your Layer & Loop order #${order.number} has been cancelled.`,
      ...(order.cancellation?.reason ? [`Reason: ${order.cancellation.reason}`] : []),
      ...(order.cancellation?.comment ? [`Note: ${order.cancellation.comment}`] : []),
    );
  } else if (order.after_sales_request?.status === "accepted") {
    const kind = order.after_sales_request.kind === "replace" ? "replacement" : "return";
    lines.push(
      `Your ${kind} request for Layer & Loop order #${order.number} has been accepted.`,
      ...(order.after_sales_request.admin_note ? [`Studio note: ${order.after_sales_request.admin_note}`] : []),
    );
  } else if (order.after_sales_request?.status === "declined") {
    const kind = order.after_sales_request.kind === "replace" ? "replacement" : "return";
    lines.push(
      `Update on your ${kind} request for Layer & Loop order #${order.number}: we could not approve it after reviewing the submitted proof.`,
      ...(order.after_sales_request.admin_note ? [`Studio note: ${order.after_sales_request.admin_note}`] : []),
    );
  } else if (order.status === "dispatched" || order.status === "out_for_delivery") {
    lines.push(
      order.status === "out_for_delivery"
        ? `Your Layer & Loop order #${order.number} is out for delivery.`
        : `Your Layer & Loop order #${order.number} has been dispatched!`,
    );
    if (order.courier || order.awb) {
      lines.push(
        `Courier: ${order.courier?.trim() || "Assigned partner"}${order.awb ? ` · AWB: ${order.awb.trim()}` : ""}`,
      );
    }
    if (trackingUrl) {
      lines.push(`Track shipment: ${trackingUrl}`);
    }
  } else if (order.status === "delivered") {
    lines.push(
      `Your Layer & Loop order #${order.number} has been delivered. We hope you love your piece!`,
      "If there is any damage or issue, please record an unboxing video and submit a return/replacement request from My Orders.",
    );
  } else if (order.confirmed_at) {
    lines.push(
      `Good news — Layer & Loop has accepted your order #${order.number}.`,
      "We are preparing and quality-checking your piece before dispatch.",
    );
  } else {
    lines.push(
      `Update for Layer & Loop order #${order.number}.`,
      `Status: ${STATUS_LABEL[order.status ?? ""] ?? order.status ?? "Received"} (Awaiting acceptance)`,
    );
  }

  if (typeof order.total === "number") {
    lines.push(
      "",
      `Total: ₹${order.total.toLocaleString("en-IN")}${order.payment_label ? ` · ${order.payment_label}` : ""}`,
    );
  }
  if (order.items?.length) {
    lines.push("", "Items:");
    for (const it of order.items) {
      const specs = [
        it.colour ? `Colour: ${it.colour}` : "",
        it.variant ? `Option: ${it.variant}` : "",
        it.engraving?.text ? `Engraving: "${it.engraving.text}"` : "",
      ]
        .filter(Boolean)
        .join(", ");
      lines.push(`- ${it.name}${specs ? ` (${specs})` : ""} x${it.qty}`);
    }
  }
  if (order.address?.line1) {
    lines.push(
      "",
      `Ship to: ${order.address.name}, ${order.address.line1}${order.address.line2 ? `, ${order.address.line2}` : ""}, ${order.address.city}, ${order.address.state} ${order.address.pin}`,
    );
  }
  lines.push("", "— Layer & Loop");
  return lines.join("\n");
}

export const statusChip = (status: string) => {
  const t = tabOf(status);
  return t === "live"
    ? "bg-primary text-primary-foreground"
    : t === "cancelled"
      ? "bg-destructive/15 text-destructive"
      : t === "returns" || t === "replaced"
        ? "bg-amber-500/15 text-amber-800 dark:text-amber-200"
        : "bg-muted text-foreground";
};

export type CustomProgress = "received" | "reviewing" | "quoted" | "accepted" | "declined";
export function customProgress(request: { deposit_status: string; status: string }): CustomProgress | null {
  if (request.deposit_status !== "paid") return null;
  if (["reviewing", "quoted", "accepted", "declined"].includes(request.status)) return request.status as CustomProgress;
  return "received";
}

/** Explicit links survive edits; older requests fall back to matching their saved snapshot. */
export function matchesSavedDesign(saved: { id: string; design: unknown }, request: { contact: unknown; design: unknown }): boolean {
  const contact = request.contact as { saved_design_id?: string } | null;
  if (contact?.saved_design_id) return contact.saved_design_id === saved.id;
  const canonical = (v: unknown): string => {
    if (Array.isArray(v)) return `[${v.map(canonical).join(",")}]`;
    if (v && typeof v === "object") return `{${Object.entries(v).sort(([a], [b]) => a.localeCompare(b)).map(([k, value]) => `${JSON.stringify(k)}:${canonical(value)}`).join(",")}}`;
    return JSON.stringify(v) ?? "null";
  };
  return saved.design != null && request.design != null && canonical(saved.design) === canonical(request.design);
}
