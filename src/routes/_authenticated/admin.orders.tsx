import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  Truck,
  XCircle,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AdminAfterSalesPanel } from "@/components/admin/after-sales-panel";
import { OrderInvoiceButton } from "@/components/order-invoice";
import {
  ALL_STATUSES,
  STATUS_LABEL,
  buildOrderShareSubject,
  buildPlainOrderShareText,
  canCustomerCancelOrder,
  fieldValue,
  orderTrackingUrl,
  type OrderAddress,
  type OrderItem,
  type OrderRecord,
} from "@/lib/account";
import { formatPrice } from "@/lib/currency";
import { fetchAdminOrdersFromFirestore, updateOrderInFirestore } from "@/lib/firebase";
import {
  createManualAdminOrder,
  listAdminOrders,
  updateAdminOrder,
} from "@/lib/orders.functions";
import { useSite, waHref } from "@/lib/site";

export const Route = createFileRoute("/_authenticated/admin/orders")({
  validateSearch: (
    s: Record<string, unknown>,
  ): { q?: string | undefined; status?: string | undefined } => ({
    ...(typeof s["q"] === "string" ? { q: s["q"] } : {}),
    ...(typeof s["status"] === "string" ? { status: s["status"] } : {}),
  }),
  component: AdminOrders,
});

const input = "mt-1 w-full rounded-md border border-border bg-background px-3 py-2 text-sm";
const label = "block text-[11px] uppercase tracking-widest text-muted-foreground";

function paymentLabelText(o: OrderRecord) {
  if (o.payment_status === "paid") return "Paid";
  if (o.payment_status === "cod_pending") return "COD — Pay on delivery";
  return "Awaiting payment";
}

function AddressBlock({
  title,
  address,
  sameAsShipping,
}: {
  title: string;
  address: OrderAddress | null;
  sameAsShipping?: boolean;
}) {
  return (
    <div className="text-xs">
      <p className="flex items-center gap-1.5 font-semibold uppercase tracking-widest text-muted-foreground">
        <MapPin className="h-3.5 w-3.5 text-primary" /> {title}
        {sameAsShipping && (
          <span className="ml-1 font-normal normal-case tracking-normal text-muted-foreground">
            (same as shipping)
          </span>
        )}
      </p>
      {!address ? (
        <p className="mt-1.5 text-muted-foreground">No address captured</p>
      ) : (
        <div className="mt-1.5 space-y-0.5 text-foreground">
          <p className="font-semibold">{address.name}</p>
          <p className="tabular-nums text-muted-foreground">{address.phone}</p>
          <p>{address.line1}</p>
          {address.line2 && <p>{address.line2}</p>}
          <p>
            {address.city}, {address.state} — <span className="tabular-nums">{address.pin}</span>
          </p>
          {address.gstin && (
            <p className="font-mono text-[11px] text-primary">GSTIN: {address.gstin}</p>
          )}
        </div>
      )}
    </div>
  );
}

function shareButtonCopy(o: OrderRecord): { wa: string; email: string } {
  if (o.status === "dispatched" || o.status === "out_for_delivery") {
    return { wa: "Send tracking on WhatsApp", email: "Email tracking" };
  }
  if (o.status === "cancelled") {
    return { wa: "Send cancel notice (WA)", email: "Email cancel notice" };
  }
  if (o.after_sales_request?.status === "accepted" || o.after_sales_request?.status === "declined") {
    return { wa: "Send decision on WhatsApp", email: "Email decision" };
  }
  if (o.confirmed_at) {
    return { wa: "Send acceptance (WA)", email: "Email acceptance" };
  }
  return { wa: "WhatsApp customer", email: "Email customer" };
}

function AdminOrders() {
  const qc = useQueryClient();
  const site = useSite();
  const [creating, setCreating] = useState(false);
  const [dispatchingId, setDispatchingId] = useState<string | null>(null);
  const [selectedSlug, setSelectedSlug] = useState(site.products[0]?.slug ?? "");
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });

  const orders = useQuery({
    queryKey: ["admin-orders"],
    refetchInterval: 15_000,
    queryFn: async () => {
      const [srv, fsRows, sbRes] = await Promise.all([
        listAdminOrders().catch(() => [] as OrderRecord[]),
        fetchAdminOrdersFromFirestore().catch(() => [] as OrderRecord[]),
        supabase
          .from("orders")
          .select("*")
          .order("created_at", { ascending: false })
          .then(
            (r) => r.data ?? [],
            () => [],
          ),
      ]);
      const map = new Map<string, OrderRecord>();
      for (const o of srv) map.set(o.id, o);
      for (const o of fsRows) {
        if (!map.has(o.id)) map.set(o.id, o);
      }
      for (const row of sbRes) {
        if (map.has(row.id)) continue;
        const addrObj = (row.address ?? {}) as Record<string, unknown>;
        const shipping =
          (addrObj["shipping"] as OrderAddress | undefined) ??
          (addrObj["line1"] ? (addrObj as unknown as OrderAddress) : null);
        const billing = (addrObj["billing"] as OrderAddress | undefined) ?? shipping;
        map.set(row.id, {
          id: row.id,
          number: row.number,
          user_id: row.user_id,
          customer_email:
            typeof addrObj["customer_email"] === "string" ? addrObj["customer_email"] : "",
          customer_name: shipping?.name ?? "",
          customer_phone: shipping?.phone ?? "",
          items: (row.items as OrderItem[]) ?? [],
          address: shipping,
          billing_address: billing,
          billing_same_as_shipping:
            typeof addrObj["billing_same_as_shipping"] === "boolean"
              ? addrObj["billing_same_as_shipping"]
              : true,
          subtotal: Number(row.subtotal ?? 0),
          discount: Number(row.discount ?? 0),
          shipping: Number(row.shipping ?? 0),
          total: Number(row.total ?? 0),
          coupon_code: row.coupon_code ?? null,
          payment_label: row.payment_label ?? null,
          payment_status: row.payment_label?.toLowerCase().includes("cod")
            ? "cod_pending"
            : "awaiting_payment",
          whatsapp_opt_in: false,
          status: row.status,
          confirmed_at: row.confirmed_at ?? null,
          courier: row.courier ?? null,
          awb: row.awb ?? null,
          invoice_url: row.invoice_url ?? null,
          note: row.note ?? null,
          created_at: row.created_at,
          updated_at: row.updated_at,
        });
      }
      return Array.from(map.values()).sort((a, b) => b.created_at.localeCompare(a.created_at));
    },
  });

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["admin-orders"] });
    qc.invalidateQueries({ queryKey: ["admin-notifications"] });
  };

  const quick = async (
    id: string,
    patch: {
      status?: string;
      confirmed_at?: string;
      payment_status?: "cod_pending" | "awaiting_payment" | "paid";
    },
    msg: string,
  ) => {
    try {
      await Promise.all([
        updateAdminOrder({ data: { id, ...patch } }),
        updateOrderInFirestore(id, patch).catch(() => {}),
      ]);
      toast.success(msg);
      refresh();
    } catch {
      toast.error("Couldn't update order");
    }
  };

  const markDispatched = async (id: string, e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const courier = fieldValue(fd, "courier") || null;
    const awb = fieldValue(fd, "awb") || null;
    if (!awb) {
      toast.error("Enter the AWB / tracking number to dispatch this order.");
      return;
    }
    const patch = { status: "dispatched", courier, awb };
    try {
      await Promise.all([
        updateAdminOrder({ data: { id, ...patch } }),
        updateOrderInFirestore(id, patch).catch(() => {}),
      ]);
      setDispatchingId(null);
      toast.success("Marked dispatched — ready to share tracking via Email or WhatsApp.");
      refresh();
    } catch {
      toast.error("Couldn't mark order dispatched");
    }
  };

  const update = async (id: string, e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const patch = {
      status: fieldValue(fd, "status"),
      courier: fieldValue(fd, "courier") || null,
      awb: fieldValue(fd, "awb") || null,
      note: fieldValue(fd, "note") || null,
      payment_status: fieldValue(fd, "payment_status") as
        | "cod_pending"
        | "awaiting_payment"
        | "paid",
    };
    try {
      await Promise.all([
        updateAdminOrder({ data: { id, ...patch } }),
        updateOrderInFirestore(id, patch).catch(() => {}),
      ]);
      toast.success("Order updated");
      refresh();
    } catch {
      toast.error("Couldn't update order");
    }
  };

  const activeProduct = site.bySlug(selectedSlug) ?? site.products[0];

  const create = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const p = site.bySlug(fieldValue(fd, "product"));
    const qty = Math.max(1, Number(fieldValue(fd, "qty")) || 1);
    const customerName = fieldValue(fd, "customer_name");
    const customerEmail = fieldValue(fd, "customer_email");
    const customerPhone = fieldValue(fd, "customer_phone");
    const colour = fieldValue(fd, "colour") || undefined;
    const variant = fieldValue(fd, "variant") || undefined;
    if (!p || !customerName || !customerEmail || !customerPhone) {
      toast.error("Enter customer name, email, 10-digit mobile and product");
      return;
    }
    try {
      await createManualAdminOrder({
        data: {
          customerName,
          customerEmail,
          customerPhone,
          slug: p.slug,
          name: p.name,
          qty,
          price: p.price + (p.variants.find((v) => v.name === variant)?.price ?? 0),
          ...(colour ? { colour } : {}),
          ...(variant ? { variant } : {}),
          ...(p.image ? { image: p.image } : {}),
          paymentLabel: fieldValue(fd, "payment") || "UPI",
        },
      });
      setCreating(false);
      refresh();
      toast.success("Order created");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't create order");
    }
  };

  const filtered = (orders.data ?? []).filter((o) => {
    const statusMatch =
      !search.status ||
      (search.status === "pending_after_sales"
        ? o.after_sales_request?.status === "pending"
        : o.status === search.status);
    const qMatch =
      !search.q ||
      `${o.number} ${o.customer_name} ${o.customer_email} ${o.customer_phone} ${o.address?.city ?? ""} ${o.address?.pin ?? ""} ${o.awb ?? ""}`
        .toLowerCase()
        .includes(search.q.toLowerCase());
    return statusMatch && qMatch;
  });

  const pendingReturnsCount = (orders.data ?? []).filter(
    (o) => o.after_sales_request?.status === "pending",
  ).length;

  return (
    <div className="max-w-5xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Orders</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Accept orders, mark dispatched with tracking, send one-click Email or WhatsApp updates, and review return unboxing videos.
          </p>
        </div>
        <button
          onClick={() => setCreating(!creating)}
          className="rounded-full bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground"
        >
          {creating ? "Close" : "New order"}
        </button>
      </div>

      {creating && (
        <form
          onSubmit={create}
          className="mt-6 grid gap-3 rounded-xl border border-border bg-card p-5 sm:grid-cols-4"
        >
          <label className={label}>
            Customer name
            <input name="customer_name" required placeholder="Asha Rao" className={input} />
          </label>
          <label className={label}>
            Customer email
            <input
              name="customer_email"
              type="email"
              required
              placeholder="asha@example.com"
              className={input}
            />
          </label>
          <label className={label}>
            Mobile (10 digits)
            <input
              name="customer_phone"
              inputMode="numeric"
              maxLength={10}
              required
              placeholder="9876543210"
              className={input}
            />
          </label>
          <label className={label}>
            Payment method
            <input name="payment" defaultValue="UPI" className={input} />
          </label>
          <label className={`${label} sm:col-span-2`}>
            Product
            <select
              name="product"
              value={activeProduct?.slug ?? ""}
              onChange={(e) => setSelectedSlug(e.target.value)}
              className={input}
            >
              {site.products.map((p) => (
                <option key={p.slug} value={p.slug}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <label className={label}>
            Colour
            {activeProduct?.colours.length ? (
              <select name="colour" className={input}>
                {activeProduct.colours.map((c) => (
                  <option key={c.name} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>
            ) : (
              <input name="colour" placeholder="Default" className={input} />
            )}
          </label>
          <label className={label}>
            Size / Option
            {activeProduct?.variants.length ? (
              <select name="variant" className={input}>
                {activeProduct.variants.map((v) => (
                  <option key={v.name} value={v.name}>
                    {v.name}
                  </option>
                ))}
              </select>
            ) : (
              <input name="variant" placeholder="Standard" className={input} />
            )}
          </label>
          <label className={label}>
            Qty
            <input name="qty" type="number" min={1} defaultValue={1} className={input} />
          </label>
          <button className="self-end rounded-full bg-foreground py-2 text-sm text-background sm:col-span-3">
            Create order
          </button>
        </form>
      )}

      <div className="mt-6 flex flex-wrap gap-2">
        <input
          value={search.q ?? ""}
          onChange={(e) =>
            navigate({ search: (p) => ({ ...p, q: e.target.value || undefined }), replace: true })
          }
          placeholder="Search order no., AWB, customer name, phone, email, city or PIN"
          className="min-w-0 flex-1 rounded-md border border-border bg-background px-3 py-2 text-sm"
        />
        <select
          value={search.status ?? ""}
          onChange={(e) =>
            navigate({
              search: (p) => ({ ...p, status: e.target.value || undefined }),
              replace: true,
            })
          }
          className="rounded-md border border-border bg-background px-3 py-2 text-sm"
        >
          <option value="">All statuses</option>
          <option value="pending_after_sales">
            Pending return / replace{pendingReturnsCount ? ` (${pendingReturnsCount})` : ""}
          </option>
          {ALL_STATUSES.map((s) => (
            <option key={s} value={s}>
              {STATUS_LABEL[s]}
            </option>
          ))}
        </select>
      </div>

      <ul className="mt-6 space-y-5">
        {filtered.length === 0 && (
          <p className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
            No orders match this filter yet.
          </p>
        )}
        {filtered.map((o) => {
          const shareText = buildPlainOrderShareText(o);
          const shareSubject = buildOrderShareSubject(o);
          const btnCopy = shareButtonCopy(o);
          const trackingUrl = orderTrackingUrl(o.awb);
          const customerMailto = o.customer_email
            ? `mailto:${encodeURIComponent(o.customer_email)}?subject=${encodeURIComponent(shareSubject)}&body=${encodeURIComponent(shareText)}`
            : null;
          const customerWaUrl = o.customer_phone ? waHref(o.customer_phone, shareText) : null;
          const preShip = canCustomerCancelOrder(o);

          return (
            <li key={o.id} className="rounded-2xl border border-border bg-background p-5 md:p-6">
              {/* Top header — inline status metadata (no pill clusters) */}
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm">
                    <span className="font-mono text-base font-bold tabular-nums">#{o.number}</span>
                    <span className="text-muted-foreground">·</span>
                    <span className="font-semibold text-foreground">
                      {STATUS_LABEL[o.status] ?? o.status}
                    </span>
                    <span className="text-muted-foreground">·</span>
                    {o.confirmed_at ? (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-primary">
                        <CheckCircle2 className="h-3.5 w-3.5" /> Accepted
                      </span>
                    ) : o.status === "cancelled" ? (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-destructive">
                        <XCircle className="h-3.5 w-3.5" /> Cancelled
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 dark:text-amber-300">
                        <Clock className="h-3.5 w-3.5" /> Awaiting acceptance
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground tabular-nums">
                    {o.payment_label ?? "Payment"} · {paymentLabelText(o)}
                    {o.coupon_code ? ` · Coupon ${o.coupon_code}` : ""} · Placed{" "}
                    {new Date(o.created_at).toLocaleString("en-IN", {
                      dateStyle: "medium",
                      timeStyle: "short",
                    })}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <OrderInvoiceButton order={o} />
                  {!o.confirmed_at && o.status !== "cancelled" && (
                    <button
                      type="button"
                      onClick={() =>
                        quick(
                          o.id,
                          { confirmed_at: new Date().toISOString() },
                          "Order accepted — ready to notify customer.",
                        )
                      }
                      className="rounded-full bg-primary px-3.5 py-1.5 text-xs font-semibold text-primary-foreground"
                    >
                      Accept order
                    </button>
                  )}
                  {preShip && (
                    <button
                      type="button"
                      onClick={() => setDispatchingId((cur) => (cur === o.id ? null : o.id))}
                      className="inline-flex items-center gap-1.5 rounded-full border border-foreground px-3.5 py-1.5 text-xs font-semibold hover:bg-foreground hover:text-background"
                    >
                      <Truck className="h-3.5 w-3.5" />
                      {dispatchingId === o.id ? "Close dispatch" : "Mark dispatched"}
                    </button>
                  )}
                  {o.status !== "cancelled" && (
                    <button
                      type="button"
                      onClick={() =>
                        window.confirm("Cancel/decline this order?") &&
                        quick(o.id, { status: "cancelled" }, "Order cancelled")
                      }
                      className="rounded-full border border-destructive px-3 py-1.5 text-xs text-destructive"
                    >
                      Cancel
                    </button>
                  )}
                </div>
              </div>

              {/* Quick inline Dispatch with Tracking form */}
              {dispatchingId === o.id && (
                <form
                  onSubmit={(e) => markDispatched(o.id, e)}
                  className="grid gap-3 border-b border-border py-4 sm:grid-cols-3"
                >
                  <label className={label}>
                    Courier partner
                    <input
                      name="courier"
                      defaultValue={o.courier ?? ""}
                      placeholder="e.g. Delhivery, Blue Dart"
                      className={input}
                    />
                  </label>
                  <label className={label}>
                    AWB / Tracking number
                    <input
                      name="awb"
                      required
                      defaultValue={o.awb ?? ""}
                      placeholder="e.g. 142981234567"
                      className={`${input} font-mono`}
                    />
                  </label>
                  <button
                    type="submit"
                    className="self-end rounded-full bg-foreground py-2 text-xs font-semibold text-background hover:opacity-90"
                  >
                    Save tracking &amp; mark dispatched
                  </button>
                </form>
              )}

              {/* Customer contact + stage-specific 1-click Email/WhatsApp links */}
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-border py-3.5 text-xs">
                <span className="font-semibold text-foreground">
                  {o.customer_name || o.address?.name || "Customer"}
                </span>
                {o.customer_phone && (
                  <a
                    href={`tel:${o.customer_phone}`}
                    className="inline-flex items-center gap-1 tabular-nums text-muted-foreground hover:text-foreground"
                  >
                    <Phone className="h-3.5 w-3.5 text-primary" /> {o.customer_phone}
                  </a>
                )}
                {o.customer_email && (
                  <a
                    href={`mailto:${o.customer_email}`}
                    className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground"
                  >
                    <Mail className="h-3.5 w-3.5 text-primary" /> {o.customer_email}
                  </a>
                )}
                <div className="ml-auto flex flex-wrap items-center gap-2">
                  {customerWaUrl && (
                    <a
                      href={customerWaUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-full bg-primary px-3 py-1.5 text-[11px] font-semibold text-primary-foreground hover:opacity-90"
                    >
                      <MessageCircle className="h-3.5 w-3.5" /> {btnCopy.wa}
                    </a>
                  )}
                  {customerMailto && (
                    <a
                      href={customerMailto}
                      className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-[11px] font-medium hover:border-foreground"
                    >
                      <Mail className="h-3.5 w-3.5" /> {btnCopy.email}
                    </a>
                  )}
                </div>
              </div>

              {/* Active tracking summary when dispatched */}
              {(o.courier || o.awb) && (
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border py-3 text-xs">
                  <p className="flex items-center gap-2 text-foreground">
                    <Truck className="h-3.5 w-3.5 text-primary" />
                    <span>{o.courier || "Courier"}</span>
                    {o.awb && (
                      <>
                        <span className="text-muted-foreground">·</span>
                        <span className="font-mono font-semibold tabular-nums">AWB {o.awb}</span>
                      </>
                    )}
                  </p>
                  {trackingUrl && (
                    <a
                      href={trackingUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-medium underline underline-offset-4"
                    >
                      Open tracking link <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              )}

              {/* Line items — flattened single-elevation section */}
              <div className="border-b border-border py-4">
                <p className="text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">
                  Items ordered
                </p>
                <ul className="mt-2.5 divide-y divide-border/70">
                  {(o.items as OrderItem[]).map((item, idx) => {
                    const specs = [
                      item.colour ? `Colour: ${item.colour}` : "",
                      item.variant ? `Option: ${item.variant}` : "",
                      item.engraving?.text
                        ? `Engraving: “${item.engraving.text}”${item.engraving.remarks ? ` (${item.engraving.remarks})` : ""}`
                        : "",
                    ]
                      .filter(Boolean)
                      .join(" · ");
                    return (
                      <li key={idx} className="flex items-center gap-3 py-2.5 text-sm first:pt-0">
                        {item.image ? (
                          <img
                            src={item.image}
                            alt=""
                            className="h-11 w-11 shrink-0 rounded-md object-cover"
                          />
                        ) : (
                          <span className="h-11 w-11 shrink-0 rounded-md bg-muted" />
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="font-semibold">
                            {item.name} × <span className="tabular-nums">{item.qty}</span>
                          </p>
                          {specs && <p className="mt-0.5 text-xs text-muted-foreground">{specs}</p>}
                        </div>
                        <div className="text-right tabular-nums">
                          <p className="font-semibold">{formatPrice(item.price * item.qty)}</p>
                          <p className="text-[11px] text-muted-foreground">
                            {formatPrice(item.price)} each
                          </p>
                        </div>
                      </li>
                    );
                  })}
                </ul>
                <div className="mt-2 flex flex-wrap items-center justify-end gap-4 border-t border-border/70 pt-3 text-xs tabular-nums text-muted-foreground">
                  <span>Subtotal: {formatPrice(Number(o.subtotal))}</span>
                  {Number(o.discount) > 0 && (
                    <span>Discount: −{formatPrice(Number(o.discount))}</span>
                  )}
                  <span>
                    Shipping: {Number(o.shipping) > 0 ? formatPrice(Number(o.shipping)) : "Free"}
                  </span>
                  <span className="text-sm font-bold text-foreground">
                    Total: {formatPrice(Number(o.total))}
                  </span>
                </div>
              </div>

              {/* Cancellation summary if cancelled */}
              {o.cancellation && (
                <div className="border-b border-border py-3.5 text-xs">
                  <p className="font-semibold text-destructive">
                    Cancelled by {o.cancellation.cancelled_by} · {o.cancellation.reason}
                  </p>
                  {o.cancellation.comment && (
                    <p className="mt-1 text-muted-foreground">“{o.cancellation.comment}”</p>
                  )}
                </div>
              )}

              {/* Return / replacement unboxing proof & Accept/Decline controls */}
              <AdminAfterSalesPanel order={o} onUpdated={refresh} />

              {/* Shipping & Billing Addresses */}
              <div className="grid gap-4 border-b border-border py-4 sm:grid-cols-2">
                <AddressBlock title="Shipping address" address={o.address} />
                <AddressBlock
                  title="Billing address"
                  address={o.billing_same_as_shipping ? o.address : o.billing_address}
                  sameAsShipping={o.billing_same_as_shipping}
                />
              </div>

              {/* Full status & tracking update controls */}
              <form
                key={`${o.id}-${o.status}-${o.courier ?? ""}-${o.awb ?? ""}-${o.payment_status}`}
                onSubmit={(e) => update(o.id, e)}
                className="grid gap-3 pt-4 sm:grid-cols-4"
              >
                <label className={label}>
                  Order status
                  <select name="status" defaultValue={o.status} className={input}>
                    {ALL_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {STATUS_LABEL[s]}
                      </option>
                    ))}
                  </select>
                </label>
                <label className={label}>
                  Payment status
                  <select name="payment_status" defaultValue={o.payment_status} className={input}>
                    <option value="cod_pending">COD (Pay on delivery)</option>
                    <option value="awaiting_payment">Awaiting payment</option>
                    <option value="paid">Paid</option>
                  </select>
                </label>
                <label className={label}>
                  Courier
                  <input name="courier" defaultValue={o.courier ?? ""} className={input} />
                </label>
                <label className={label}>
                  AWB tracking
                  <input
                    name="awb"
                    defaultValue={o.awb ?? ""}
                    className={`${input} font-mono`}
                  />
                </label>
                <label className={`${label} sm:col-span-3`}>
                  Note to customer
                  <input name="note" defaultValue={o.note ?? ""} className={input} />
                </label>
                <button className="self-end rounded-full border border-foreground py-2 text-sm font-medium hover:bg-foreground hover:text-background">
                  Save changes
                </button>
              </form>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
