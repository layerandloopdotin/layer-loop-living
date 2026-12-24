import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Check, CheckCircle2, Clock, ExternalLink, Truck, XCircle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { OrderAfterSalesSection } from "@/components/account/order-after-sales";
import { OrderInvoiceButton } from "@/components/order-invoice";
import { formatPrice } from "@/lib/currency";
import {
  STATUS_LABEL,
  STEPS,
  orderAcceptanceState,
  orderTrackingUrl,
  stepIndex,
  type AfterSalesRequest,
  type OrderAddress,
  type OrderCancellation,
  type OrderItem,
} from "@/lib/account";
import { fetchMyOrdersFromFirestore } from "@/lib/firebase";
import { getCustomerOrder } from "@/lib/orders.functions";
import { getOrderTracking } from "@/lib/shiprocket.functions";

export const Route = createFileRoute("/_authenticated/account/orders/$id")({ component: OrderPage });

type Addr = Partial<OrderAddress>;
const fmt = (d: string) => new Date(d).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });

function OrderPage() {
  const { id } = Route.useParams();
  const track = useServerFn(getOrderTracking);
  const q = useQuery({
    queryKey: ["order", id],
    refetchInterval: 15_000,
    queryFn: async () => {
      const srv = await getCustomerOrder({ data: { id } }).catch(() => null);
      if (srv) return srv;
      const fsList = await fetchMyOrdersFromFirestore().catch(() => []);
      const fsMatch = fsList.find((o) => o.id === id);
      if (fsMatch) return fsMatch;
      const { data, error } = await supabase
        .from("orders")
        .select("*, order_events(status, note, created_at)")
        .eq("id", id)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  const t = useQuery({
    queryKey: ["tracking", id],
    enabled: !!q.data?.awb,
    refetchInterval: 5 * 60_000,
    queryFn: () => track({ data: { orderId: id } }),
  });

  if (q.isPending) return <p className="text-sm text-muted-foreground">Loading…</p>;
  const o = q.data;
  if (!o)
    return (
      <p className="text-sm">
        Order not found.{" "}
        <Link to="/account/orders" className="underline">
          Back to orders
        </Link>
      </p>
    );

  const items = o.items as OrderItem[];
  const rawAddr = (o.address ?? {}) as Record<string, unknown>;
  const addr = ((rawAddr["shipping"] as Addr | undefined) ?? rawAddr) as Addr;
  const billingAddr = ((rawAddr["billing"] as Addr | undefined) ??
    ("billing_address" in o ? (o.billing_address as Addr | null) : null)) as Addr | null;
  const step = stepIndex(o.status);
  const events = [
    ...("order_events" in o && Array.isArray(o.order_events) ? o.order_events : []),
  ].sort((a, b) => a.created_at.localeCompare(b.created_at));
  const when = (s: string) => events.find((e) => e.status === s)?.created_at;
  const acceptance = orderAcceptanceState(o);
  const cancellation =
    "cancellation" in o ? (o.cancellation as OrderCancellation | null | undefined) : null;
  const afterSalesRequest =
    "after_sales_request" in o
      ? (o.after_sales_request as AfterSalesRequest | null | undefined)
      : null;

  return (
    <div className="space-y-8 print:space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link to="/account/orders" className="text-xs text-muted-foreground underline print:hidden">
            ← All orders
          </Link>
          <h2 className="mt-2 font-display text-2xl font-bold tabular-nums">Order #{o.number}</h2>
          <p className="text-sm text-muted-foreground tabular-nums">
            Placed {fmt(o.created_at)} ·{" "}
            <span className="font-medium text-foreground">{STATUS_LABEL[o.status] ?? o.status}</span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <OrderInvoiceButton
            order={{
              id: o.id,
              number: o.number,
              customer_email:
                "customer_email" in o ? String(o.customer_email ?? "") : String(rawAddr["customer_email"] ?? ""),
              customer_name: addr.name ?? "",
              customer_phone: addr.phone ?? "",
              items,
              address: addr,
              billing_address: billingAddr,
              billing_same_as_shipping:
                "billing_same_as_shipping" in o
                  ? Boolean(o.billing_same_as_shipping)
                  : Boolean(rawAddr["billing_same_as_shipping"] ?? true),
              subtotal: Number(o.subtotal),
              discount: Number(o.discount),
              shipping: Number(o.shipping),
              total: Number(o.total),
              coupon_code: o.coupon_code ?? null,
              payment_label: o.payment_label ?? null,
              payment_status: "payment_status" in o ? String(o.payment_status ?? "") : undefined,
              status: o.status,
              confirmed_at: o.confirmed_at ?? null,
              invoice_url: o.invoice_url ?? null,
              created_at: o.created_at,
            }}
          />
        </div>
      </div>

      {/* Truthful Company Acceptance Banner */}
      {acceptance === "accepted" && o.confirmed_at ? (
        <div className="border-l-2 border-primary pl-4 py-1">
          <p className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <CheckCircle2 className="h-4 w-4 text-primary" /> Accepted by Layer &amp; Loop
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
            Your order was accepted on {fmt(o.confirmed_at)}. Each piece is printed for you and checked before dispatch.
          </p>
        </div>
      ) : acceptance === "cancelled" ? (
        <div className="border-l-2 border-destructive pl-4 py-1">
          <p className="flex items-center gap-2 text-sm font-semibold text-destructive">
            <XCircle className="h-4 w-4" /> Order cancelled
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {cancellation?.reason
              ? `Reason: ${cancellation.reason}${cancellation.comment ? ` — ${cancellation.comment}` : ""}`
              : o.note || "This order has been cancelled."}
          </p>
        </div>
      ) : (
        <div className="border-l-2 border-amber-500 pl-4 py-1">
          <p className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <Clock className="h-4 w-4 text-amber-600" /> Awaiting studio acceptance
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
            We've received your order on {fmt(o.created_at)}. Our studio is reviewing it and will accept it shortly — this page updates automatically.
          </p>
        </div>
      )}

      {/* Dispatched-with-tracking highlight */}
      {(o.status === "dispatched" || o.status === "out_for_delivery") && (
        <div className="rounded-xl border border-border bg-card/60 p-4 text-sm">
          <p className="flex items-center gap-2 font-semibold text-foreground">
            <Truck className="h-4 w-4 text-primary" />
            {o.status === "out_for_delivery" ? "Out for delivery" : "Dispatched with tracking"}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {o.courier || o.awb ? (
              <>
                {o.courier ?? "Courier partner"}
                {o.awb && (
                  <>
                    {" "}
                    · AWB <span className="font-mono font-semibold text-foreground tabular-nums">{o.awb}</span>
                  </>
                )}
              </>
            ) : (
              "Your parcel has left our studio. Tracking number will appear here shortly."
            )}
          </p>
          {orderTrackingUrl(o.awb) && (
            <a
              href={t.data?.url ?? orderTrackingUrl(o.awb)!}
              target="_blank"
              rel="noreferrer"
              className="mt-2.5 inline-flex items-center gap-1.5 text-xs font-semibold text-foreground underline underline-offset-4"
            >
              Track parcel <ExternalLink className="h-3 w-3" />
            </a>
          )}
        </div>
      )}

      {step >= 0 ? (
        <ol className="grid gap-4 sm:grid-cols-5">
          {STEPS.map((s, i) => (
            <li key={s} className="flex items-start gap-3 sm:flex-col sm:gap-2">
              <span
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs ${
                  i <= step ? "bg-primary text-primary-foreground" : "border border-border text-muted-foreground"
                }`}
              >
                {i <= step ? <Check className="h-4 w-4" /> : i + 1}
              </span>
              <div>
                <p className={`text-sm ${i <= step ? "font-semibold" : "text-muted-foreground"}`}>
                  {STATUS_LABEL[s]}
                </p>
                {when(s) && <p className="text-[11px] text-muted-foreground">{fmt(when(s)!)}</p>}
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <div className="rounded-xl border border-border p-5 text-sm">
          <p className="font-semibold">{STATUS_LABEL[o.status] ?? o.status}</p>
          {o.note && <p className="mt-1 text-muted-foreground">{o.note}</p>}
        </div>
      )}

      {/* Cancel (before dispatch) + Return / Replace with Unboxing Media */}
      <OrderAfterSalesSection
        order={{
          id: o.id,
          number: o.number,
          status: o.status,
          items,
          cancellation,
          after_sales_request: afterSalesRequest,
        }}
      />

      <div className="rounded-xl border border-border p-5 print:hidden">
        <p className="flex items-center gap-2 text-sm font-semibold">
          <Truck className="h-4 w-4 text-primary" /> Tracking
        </p>
        {!o.awb ? (
          <p className="mt-2 text-sm text-muted-foreground">
            Tracking details appear once your order is dispatched.
          </p>
        ) : (
          <>
            <p className="mt-2 text-sm">
              {o.courier ?? "Courier"} · AWB <span className="font-mono">{o.awb}</span>
              {t.data?.status && <> · {t.data.status}</>}
              {t.data?.etd && <> · Expected {new Date(t.data.etd).toLocaleDateString("en-IN")}</>}
            </p>
            {t.data?.scans.length ? (
              <ul className="mt-4 space-y-3 border-l border-border pl-4">
                {t.data.scans.map((s, i) => (
                  <li key={i} className="text-xs">
                    <p className="font-medium">{s.activity}</p>
                    <p className="text-muted-foreground">
                      {s.location} · {s.date}
                    </p>
                  </li>
                ))}
              </ul>
            ) : null}
            <a
              href={t.data?.url ?? orderTrackingUrl(o.awb) ?? `https://shiprocket.co/tracking/${o.awb}`}
              target="_blank"
              rel="noreferrer"
              className="mt-4 inline-flex items-center gap-1.5 text-xs underline"
            >
              Track on Shiprocket <ExternalLink className="h-3 w-3" />
            </a>
          </>
        )}
      </div>

      <div className="grid gap-6 md:grid-cols-[1.5fr_1fr]">
        <ul className="divide-y divide-border border-y border-border">
          {items.map((it, i) => (
            <li key={i} className="flex items-center gap-4 py-4">
              {it.image ? (
                <img src={it.image} alt="" className="h-16 w-16 rounded-lg object-cover" />
              ) : (
                <span className="h-16 w-16 rounded-lg bg-muted" />
              )}
              <div className="flex-1 text-sm">
                <p className="font-semibold">{it.name}</p>
                {(it.colour || it.variant) && (
                  <p className="text-xs text-muted-foreground">
                    {[it.colour && `Colour: ${it.colour}`, it.variant].filter(Boolean).join(" · ")}
                  </p>
                )}
                {it.engraving?.text && (
                  <p className="text-xs text-muted-foreground">Engraving: “{it.engraving.text}”</p>
                )}
                <p className="text-xs text-muted-foreground">Qty {it.qty}</p>
              </div>
              <p className="text-sm tabular-nums">{formatPrice(it.price * it.qty)}</p>
            </li>
          ))}
        </ul>
        <div className="space-y-4 text-sm">
          <dl className="space-y-1.5 rounded-xl bg-card p-5 tabular-nums">
            <div className="flex justify-between">
              <dt className="text-muted-foreground">Subtotal</dt>
              <dd>{formatPrice(Number(o.subtotal))}</dd>
            </div>
            {Number(o.discount) > 0 && (
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Discount</dt>
                <dd>− {formatPrice(Number(o.discount))}</dd>
              </div>
            )}
            <div className="flex justify-between">
              <dt className="text-muted-foreground">Shipping</dt>
              <dd>{Number(o.shipping) ? formatPrice(Number(o.shipping)) : "Free"}</dd>
            </div>
            <div className="flex justify-between border-t border-border pt-2 font-semibold">
              <dt>Total</dt>
              <dd>{formatPrice(Number(o.total))}</dd>
            </div>
            {o.payment_label && (
              <p className="pt-2 text-xs text-muted-foreground">Payment: {o.payment_label}</p>
            )}
          </dl>
          {addr.line1 && (
            <div className="rounded-xl border border-border p-5">
              <p className="text-xs uppercase tracking-widest text-muted-foreground">Shipping address</p>
              <p className="mt-2">
                {addr.name} · {addr.phone}
              </p>
              <p className="text-muted-foreground">
                {addr.line1}
                {addr.line2 ? `, ${addr.line2}` : ""}, {addr.city}, {addr.state} {addr.pin}
              </p>
            </div>
          )}
          {billingAddr?.line1 && (
            <div className="rounded-xl border border-border p-5">
              <p className="text-xs uppercase tracking-widest text-muted-foreground">Billing address</p>
              <p className="mt-2">
                {billingAddr.name} · {billingAddr.phone}
              </p>
              <p className="text-muted-foreground">
                {billingAddr.line1}
                {billingAddr.line2 ? `, ${billingAddr.line2}` : ""}, {billingAddr.city}, {billingAddr.state} {billingAddr.pin}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
