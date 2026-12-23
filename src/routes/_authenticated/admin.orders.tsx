import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Mail, MapPin, MessageCircle, Phone, Receipt } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import {
  ALL_STATUSES,
  STATUS_LABEL,
  statusChip,
  fieldValue,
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
import { useSite } from "@/lib/site";

export const Route = createFileRoute("/_authenticated/admin/orders")({
  validateSearch: (s: Record<string, unknown>): { q?: string | undefined; status?: string | undefined } => ({
    ...(typeof s["q"] === "string" ? { q: s["q"] } : {}),
    ...(typeof s["status"] === "string" ? { status: s["status"] } : {}),
  }),
  component: AdminOrders,
});

const input = "mt-1 w-full rounded-md border border-border bg-background px-3 py-2 text-sm";
const label = "block text-[11px] uppercase tracking-widest text-muted-foreground";

function paymentBadgeLabel(o: OrderRecord) {
  if (o.payment_status === "paid") return "Paid";
  if (o.payment_status === "cod_pending") return "COD — Pay on delivery";
  return "Online — Awaiting confirmation";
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
    <div className="rounded-lg border border-border/80 bg-background/70 p-3.5 text-xs">
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 font-semibold uppercase tracking-widest text-muted-foreground">
          <MapPin className="h-3.5 w-3.5 text-primary" /> {title}
        </p>
        {sameAsShipping && (
          <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
            Same as shipping
          </span>
        )}
      </div>
      {!address ? (
        <p className="mt-2 text-muted-foreground">No address captured</p>
      ) : (
        <div className="mt-2 space-y-0.5 text-foreground">
          <p className="font-semibold">{address.name}</p>
          <p className="text-muted-foreground">{address.phone}</p>
          <p>{address.line1}</p>
          {address.line2 && <p>{address.line2}</p>}
          <p>
            {address.city}, {address.state} — {address.pin}
          </p>
          {address.gstin && <p className="font-mono text-[11px] text-primary">GSTIN: {address.gstin}</p>}
        </div>
      )}
    </div>
  );
}

function AdminOrders() {
  const qc = useQueryClient();
  const site = useSite();
  const [creating, setCreating] = useState(false);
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
    patch: { status?: string; confirmed_at?: string; payment_status?: "cod_pending" | "awaiting_payment" | "paid" },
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

  const update = async (id: string, e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const patch = {
      status: fieldValue(fd, "status"),
      courier: fieldValue(fd, "courier") || null,
      awb: fieldValue(fd, "awb") || null,
      invoice_url: fieldValue(fd, "invoice_url") || null,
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

  const filtered = (orders.data ?? []).filter(
    (o) =>
      (!search.status || o.status === search.status) &&
      (!search.q ||
        `${o.number} ${o.customer_name} ${o.customer_email} ${o.customer_phone} ${o.address?.city ?? ""} ${o.address?.pin ?? ""}`
          .toLowerCase()
          .includes(search.q.toLowerCase())),
  );

  return (
    <div className="max-w-5xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Orders</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Full order sheets with item colours, size/variant options, engraving notes, customer contact, and shipping &amp; billing addresses.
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
        <form onSubmit={create} className="mt-6 grid gap-3 rounded-xl border border-border bg-card p-5 sm:grid-cols-4">
          <label className={label}>
            Customer name
            <input name="customer_name" required placeholder="Asha Rao" className={input} />
          </label>
          <label className={label}>
            Customer email
            <input name="customer_email" type="email" required placeholder="asha@example.com" className={input} />
          </label>
          <label className={label}>
            Mobile (10 digits)
            <input name="customer_phone" inputMode="numeric" maxLength={10} required placeholder="9876543210" className={input} />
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
          placeholder="Search order no., customer name, phone, email, city or PIN"
          className="min-w-0 flex-1 rounded-md border border-border bg-background px-3 py-2 text-sm"
        />
        <select
          value={search.status ?? ""}
          onChange={(e) =>
            navigate({ search: (p) => ({ ...p, status: e.target.value || undefined }), replace: true })
          }
          className="rounded-md border border-border bg-background px-3 py-2 text-sm"
        >
          <option value="">All statuses</option>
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
            No orders yet. Once a customer places an order at checkout, it appears here immediately with every item, colour, size, and address.
          </p>
        )}
        {filtered.map((o) => (
          <li key={o.id} className="rounded-2xl border border-border bg-card/30 p-5 md:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
              <div className="flex flex-wrap items-center gap-2.5 text-sm">
                <span className="font-display text-base font-bold">#{o.number}</span>
                <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${statusChip(o.status)}`}>
                  {STATUS_LABEL[o.status] ?? o.status}
                </span>
                <span className="rounded-full border border-border bg-background px-2.5 py-0.5 text-[11px] font-medium">
                  {o.payment_label ?? "Payment"} · {paymentBadgeLabel(o)}
                </span>
                {o.coupon_code && (
                  <span className="rounded-full bg-primary/15 px-2.5 py-0.5 text-[11px] font-semibold text-primary">
                    Coupon: {o.coupon_code}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {o.confirmed_at ? (
                  <span className="text-xs text-muted-foreground">
                    Confirmed {new Date(o.confirmed_at).toLocaleDateString("en-IN")}
                  </span>
                ) : (
                  <button
                    onClick={() =>
                      quick(o.id, { confirmed_at: new Date().toISOString() }, "Order confirmed")
                    }
                    className="rounded-full bg-primary px-3.5 py-1 text-xs font-semibold text-primary-foreground"
                  >
                    Confirm order
                  </button>
                )}
                {o.status !== "cancelled" && (
                  <button
                    onClick={() =>
                      window.confirm("Cancel this order?") &&
                      quick(o.id, { status: "cancelled" }, "Order cancelled")
                    }
                    className="rounded-full border border-destructive px-3 py-1 text-xs text-destructive"
                  >
                    Cancel
                  </button>
                )}
              </div>
            </div>

            {/* Customer contact summary */}
            <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs">
              <span className="font-semibold text-foreground">{o.customer_name || o.address?.name || "Customer"}</span>
              {o.customer_phone && (
                <a href={`tel:${o.customer_phone}`} className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground">
                  <Phone className="h-3.5 w-3.5 text-primary" /> {o.customer_phone}
                </a>
              )}
              {o.customer_email && (
                <a href={`mailto:${o.customer_email}`} className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground">
                  <Mail className="h-3.5 w-3.5 text-primary" /> {o.customer_email}
                </a>
              )}
              {o.whatsapp_opt_in && (
                <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-0.5 text-[11px] font-medium text-primary">
                  <MessageCircle className="h-3 w-3" /> WhatsApp updates requested
                </span>
              )}
              <span className="ml-auto text-muted-foreground">
                Placed {new Date(o.created_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}
              </span>
            </div>

            {/* Line items with colour, variant/size, engraving */}
            <div className="mt-4 rounded-xl border border-border bg-background p-4">
              <p className="text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">
                Items ordered
              </p>
              <ul className="mt-3 divide-y divide-border">
                {(o.items as OrderItem[]).map((item, idx) => (
                  <li key={idx} className="flex flex-wrap items-center gap-3 py-2.5 text-sm first:pt-0 last:pb-0">
                    {item.image ? (
                      <img src={item.image} alt="" className="h-12 w-12 shrink-0 rounded-md object-cover" />
                    ) : (
                      <span className="h-12 w-12 shrink-0 rounded-md bg-muted" />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">
                        {item.name} × {item.qty}
                      </p>
                      <div className="mt-1 flex flex-wrap gap-2 text-xs">
                        {item.colour && (
                          <span className="rounded bg-muted px-2 py-0.5 font-medium">
                            Colour: {item.colour}
                          </span>
                        )}
                        {item.variant && (
                          <span className="rounded bg-muted px-2 py-0.5 font-medium">
                            Size / Option: {item.variant}
                          </span>
                        )}
                        {item.engraving?.text && (
                          <span className="rounded bg-primary/10 px-2 py-0.5 font-medium text-primary">
                            Engraving: “{item.engraving.text}”
                            {item.engraving.remarks ? ` (${item.engraving.remarks})` : ""}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="text-right tabular-nums">
                      <p className="font-semibold">{formatPrice(item.price * item.qty)}</p>
                      <p className="text-[11px] text-muted-foreground">
                        {formatPrice(item.price)} each
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
              <div className="mt-3 flex flex-wrap items-center justify-end gap-4 border-t border-border pt-3 text-xs text-muted-foreground">
                <span>Subtotal: {formatPrice(Number(o.subtotal))}</span>
                {Number(o.discount) > 0 && <span>Discount: −{formatPrice(Number(o.discount))}</span>}
                <span>
                  Shipping: {Number(o.shipping) > 0 ? formatPrice(Number(o.shipping)) : "Free"}
                </span>
                <span className="inline-flex items-center gap-1 text-sm font-bold text-foreground">
                  <Receipt className="h-3.5 w-3.5 text-primary" /> Total: {formatPrice(Number(o.total))}
                </span>
              </div>
            </div>

            {/* Shipping & Billing Addresses */}
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <AddressBlock title="Shipping address" address={o.address} />
              <AddressBlock
                title="Billing address"
                address={o.billing_same_as_shipping ? o.address : o.billing_address}
                sameAsShipping={o.billing_same_as_shipping}
              />
            </div>

            {/* Fulfillment controls */}
            <form onSubmit={(e) => update(o.id, e)} className="mt-4 grid gap-3 sm:grid-cols-6">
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
                <input name="awb" defaultValue={o.awb ?? ""} className={input} />
              </label>
              <label className={`${label} sm:col-span-2`}>
                Invoice link
                <input name="invoice_url" type="url" defaultValue={o.invoice_url ?? ""} className={input} />
              </label>
              <label className={`${label} sm:col-span-5`}>
                Note to customer
                <input name="note" defaultValue={o.note ?? ""} className={input} />
              </label>
              <button className="self-end rounded-full border border-foreground py-2 text-sm font-medium hover:bg-foreground hover:text-background">
                Save changes
              </button>
            </form>
          </li>
        ))}
      </ul>
    </div>
  );
}
