import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { CheckCircle2, Clock, Loader2, Lock, Mail, MessageCircle } from "lucide-react";
import { Page } from "@/components/site";
import { OrderInvoiceButton } from "@/components/order-invoice";
import type { OrderAddress } from "@/lib/account";
import { formatPrice } from "@/lib/currency";
import { sendCustomerWhatsappSummary } from "@/lib/notify.functions";
import { shop } from "@/lib/shop";
import { useSite, waHref } from "@/lib/site";

export const Route = createFileRoute("/payment")({
  head: () => ({
    meta: [
      { title: "Order Confirmation — Layer & Loop" },
      { name: "description", content: "Complete or confirm your Layer & Loop order." },
      { property: "og:title", content: "Order Confirmation — Layer & Loop" },
      { property: "og:description", content: "Secure checkout confirmation for Layer & Loop objects." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Pay,
});

const COD_METHOD = "Cash on delivery (COD)";

type PendingAddr = Partial<OrderAddress> & {
  name: string;
  city: string;
  pin: string;
};

type Pending = {
  orderId?: string;
  orderRef?: string;
  email?: string;
  method: string;
  whatsappOptIn?: boolean;
  total: number;
  subtotal?: number;
  discount?: number;
  shipping?: number;
  coupon?: string;
  billingSameAsShipping?: boolean;
  address: PendingAddr;
  billingAddress?: PendingAddr;
  customerChannels?: string[];
  emailProvider?: "resend" | "webhook" | "none";
  whatsappProvider?: "cloud_api" | "webhook" | "none";
  createdAt?: string;
  items: {
    slug?: string;
    name: string;
    qty: number;
    price?: number;
    colour?: string;
    variant?: string;
    engraving?: { text: string; remarks?: string };
  }[];
};

declare global {
  interface Window {
    Razorpay?: new (o: Record<string, unknown>) => {
      open: () => void;
      on: (e: string, cb: (r: unknown) => void) => void;
    };
  }
}

function Pay() {
  const s = useSite().content("settings");
  const [pending, setPending] = useState<Pending | null>(null);
  const [checked, setChecked] = useState(false);
  const [phase, setPhase] = useState<"starting" | "paying" | "success" | "failed">("starting");
  const [message, setMessage] = useState("");
  const [waState, setWaState] = useState<"idle" | "sending" | "sent" | "manual">("idle");
  const dispatched = useRef(false);
  const started = useRef(false);

  const buildSummary = (p: Pending) => {
    const refPart = p.orderRef ? ` (#${p.orderRef})` : "";
    const itemList = p.items
      .map((i) => {
        const opts = [i.colour, i.variant].filter(Boolean).join(", ");
        return `${i.name}${opts ? ` (${opts})` : ""} × ${i.qty}${i.engraving?.text ? ` [engrave “${i.engraving.text}”]` : ""}`;
      })
      .join(", ");
    return `Layer & Loop order summary${refPart} — ${p.method}: ${itemList}. Total ${formatPrice(p.total)}. Shipping to ${p.address.name}, ${p.address.city} ${p.address.pin}.`;
  };

  useEffect(() => {
    let loaded: Pending | null = null;
    try {
      loaded = JSON.parse(sessionStorage.getItem("ll-checkout") ?? "null");
      setPending(loaded);
    } catch {
      /* ignore */
    }
    setChecked(true);
    if (loaded?.method === COD_METHOD) {
      shop.clearCart();
    }
    const alreadySentWa = Boolean(
      loaded?.customerChannels?.some((c) => c === "whatsapp" || c === "whatsapp_webhook"),
    );
    if (alreadySentWa) {
      setWaState("sent");
    } else if (loaded?.whatsappOptIn && loaded.address?.phone && !dispatched.current) {
      dispatched.current = true;
      setWaState("sending");
      sendCustomerWhatsappSummary({
        data: {
          phone: loaded.address.phone,
          summary: buildSummary(loaded),
          ...(loaded.orderRef ? { orderRef: loaded.orderRef } : {}),
        },
      })
        .then((res) => setWaState(res.sent ? "sent" : "manual"))
        .catch(() => setWaState("manual"));
    }
  }, []);

  // Online payment (Razorpay) — create the order server-side, open the checkout
  // modal, verify the signature, then mark the stored order paid.
  useEffect(() => {
    if (!pending || started.current || pending.method === COD_METHOD) return;
    started.current = true;

    const submitFor = async () => {
      // 1. create a razorpay order on the server
      const rpResp = await fetch("/api/pay/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amountInPaise: Math.round(pending.total * 100),
          receipt: pending.orderRef ?? "LL" + Date.now(),
          name: pending.address.name,
          email: pending.email,
          contact: pending.address.phone,
        }),
      });
      const rp = await rpResp.json();
      if (!rp.ok) {
        setMessage(rp.message ?? "Payment gateway error - try again.");
        setPhase("failed");
        return;
      }

      // 2. open checkout.js
      if (!window.Razorpay) {
        await new Promise<void>((res, rej) => {
          const sc = document.createElement("script");
          sc.src = "https://checkout.razorpay.com/v1/checkout.js";
          sc.onload = () => res();
          sc.onerror = () => rej(new Error("Failed to load payment library"));
          document.body.appendChild(sc);
        }).catch(() => {
          setMessage("Failed to load payment library.");
          setPhase("failed");
        });
        if (!window.Razorpay) return;
      }
      setPhase("paying");
      const rzp = new window.Razorpay({
        key: rp.order.keyId,
        amount: rp.order.amount,
        currency: rp.order.currency,
        name: "Layer & Loop",
        description: pending.items.map((i) => `${i.name} × ${i.qty}`).join(", ").slice(0, 120),
        order_id: rp.order.id,
        prefill: { name: pending.address.name, email: pending.email, contact: pending.address.phone },
        theme: { color: "#FF4925" },
        handler: async (resp: {
          razorpay_payment_id: string;
          razorpay_order_id: string;
          razorpay_signature: string;
        }) => {
          const vResp = await fetch("/api/pay/verify", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ ...resp, orderId: pending.orderId }),
          });
          const v = await vResp.json();
          if (!v.ok) {
            setMessage(v.message ?? "Verification failed");
            setPhase("failed");
            return;
          }
          // 3. the authoritative mark-paid happens server-side inside
          // /api/pay/verify (store + supabase mirror).
          sessionStorage.removeItem("ll-checkout");
          try {
            shop.clearCart();
          } catch {
            /* ignore */
          }
          setPhase("success");
        },
        modal: {
          ondismiss: () => {
            setMessage("Payment cancelled — your order is saved; complete it on WhatsApp or retry.");
            setPhase("failed");
          },
        },
      });
      rzp.open();
    };

    submitFor().catch((e) => {
      setMessage(String(e?.message ?? e).slice(0, 160));
      setPhase("failed");
    });
  }, [pending]);

  const summary = pending ? buildSummary(pending) : "Hi! I'd like to complete my order.";
  const isCod = pending?.method === COD_METHOD;
  const emailAutoSent = Boolean(
    pending?.customerChannels?.some((c) => c === "email" || c === "email_webhook"),
  );

  const invoiceOrder = pending
    ? {
        id: pending.orderId ?? "preview",
        number: pending.orderRef ?? "ORDER",
        customer_email: pending.email ?? "",
        customer_name: pending.address.name,
        customer_phone: pending.address.phone ?? "",
        items: pending.items.map((it) => ({
          slug: it.slug ?? it.name.toLowerCase().replace(/\s+/g, "-"),
          name: it.name,
          qty: it.qty,
          price: it.price ?? 0,
          ...(it.colour ? { colour: it.colour } : {}),
          ...(it.variant ? { variant: it.variant } : {}),
          ...(it.engraving ? { engraving: it.engraving } : {}),
        })),
        address: pending.address,
        billing_address: pending.billingAddress ?? pending.address,
        billing_same_as_shipping: pending.billingSameAsShipping !== false,
        subtotal: pending.subtotal ?? pending.total,
        discount: pending.discount ?? 0,
        shipping: pending.shipping ?? 0,
        total: pending.total,
        coupon_code: pending.coupon ?? null,
        payment_label: pending.method,
        payment_status: isCod ? ("cod_pending" as const) : phase === "success" ? ("paid" as const) : ("awaiting_payment" as const),
        status: "in_production",
        confirmed_at: null,
        created_at: pending.createdAt ?? new Date().toISOString(),
      }
    : null;

  if (isCod && pending) {
    const emailCopyHref = pending.email
      ? `mailto:${encodeURIComponent(pending.email)}?subject=${encodeURIComponent(`Your Layer & Loop order #${pending.orderRef ?? ""}`)}&body=${encodeURIComponent(summary)}`
      : null;

    return (
      <Page>
        <section className="flex min-h-[70vh] items-center justify-center bg-ink px-6 py-16 text-ink-foreground">
          <div className="w-full max-w-lg rounded-2xl border border-ink-line bg-ink-soft p-6 md:p-8">
            <CheckCircle2 className="h-10 w-10 text-primary" />
            <p className="mt-4 text-xs font-bold uppercase tracking-[0.22em] text-primary">
              Cash on delivery order placed
            </p>
            <h1 className="mt-2 font-display text-3xl font-bold">Order received</h1>
            <p className="mt-2 text-sm text-ink-muted">
              {pending.orderRef && (
                <>
                  Reference <span className="font-mono font-semibold tabular-nums text-ink-foreground">#{pending.orderRef}</span> ·{" "}
                </>
              )}
              Pay <span className="font-semibold tabular-nums text-ink-foreground">{formatPrice(pending.total)}</span> on delivery.
            </p>

            <div className="mt-4 flex items-center gap-2 border-l-2 border-amber-400 pl-3 py-0.5 text-xs text-ink-muted">
              <Clock className="h-4 w-4 shrink-0 text-amber-300" />
              <span>
                <strong className="text-ink-foreground">Awaiting studio acceptance</strong> — track live approval and cancel anytime before shipment under My Orders.
              </span>
            </div>

            <div className="mt-6 space-y-2 border-t border-ink-line pt-4 text-sm">
              {pending.items.map((it, idx) => {
                const opts = [it.colour, it.variant].filter(Boolean).join(" · ");
                return (
                  <div key={idx} className="flex justify-between gap-4">
                    <span className="text-ink-foreground">
                      {it.name}
                      {opts ? ` (${opts})` : ""} × {it.qty}
                      {it.engraving?.text ? ` · “${it.engraving.text}”` : ""}
                    </span>
                  </div>
                );
              })}
              <div className="grid gap-3 pt-3 text-xs text-ink-muted sm:grid-cols-2">
                <div>
                  <p className="font-semibold uppercase tracking-widest text-ink-foreground/80">
                    Shipping address
                  </p>
                  <p className="mt-1">
                    {pending.address.name}
                    {pending.address.line1 ? `, ${pending.address.line1}` : ""}, {pending.address.city}
                    {pending.address.state ? `, ${pending.address.state}` : ""} {pending.address.pin}
                  </p>
                </div>
                <div>
                  <p className="font-semibold uppercase tracking-widest text-ink-foreground/80">
                    Billing address
                  </p>
                  {pending.billingSameAsShipping !== false || !pending.billingAddress ? (
                    <p className="mt-1">Same as shipping address</p>
                  ) : (
                    <p className="mt-1">
                      {pending.billingAddress.name}
                      {pending.billingAddress.line1 ? `, ${pending.billingAddress.line1}` : ""},{" "}
                      {pending.billingAddress.city}
                      {pending.billingAddress.state ? `, ${pending.billingAddress.state}` : ""}{" "}
                      {pending.billingAddress.pin}
                      {pending.billingAddress.gstin ? ` · GSTIN ${pending.billingAddress.gstin}` : ""}
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* Built-in one-click Email & WhatsApp receipt actions */}
            <div className="mt-5 space-y-3 border-y border-ink-line py-4 text-xs">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="flex items-center gap-1.5 font-semibold text-ink-foreground">
                    <Mail className="h-3.5 w-3.5 text-primary" /> Save email copy
                  </p>
                  <p className="mt-0.5 text-ink-muted">
                    {emailAutoSent
                      ? `Sent automatically to ${pending.email}.`
                      : `One-click email receipt ready${pending.email ? ` for ${pending.email}` : ""}.`}
                  </p>
                </div>
                {emailCopyHref && (
                  <a
                    href={emailCopyHref}
                    className="shrink-0 rounded-full border border-ink-line px-3 py-1 text-[11px] font-medium text-ink-foreground hover:border-ink-foreground"
                  >
                    Email copy
                  </a>
                )}
              </div>

              {pending.whatsappOptIn && (
                <div className="flex items-start justify-between gap-3 border-t border-ink-line pt-3">
                  <div>
                    <p className="flex items-center gap-1.5 font-semibold text-ink-foreground">
                      <MessageCircle className="h-3.5 w-3.5 text-primary" /> Save on WhatsApp
                    </p>
                    <p className="mt-0.5 text-ink-muted">
                      {waState === "sent"
                        ? `Sent automatically to ${pending.address.phone}.`
                        : "Open a pre-filled WhatsApp summary for this order."}
                    </p>
                  </div>
                  {s.whatsapp && (
                    <a
                      href={waHref(s.whatsapp, summary)}
                      target="_blank"
                      rel="noreferrer"
                      className="shrink-0 rounded-full bg-primary px-3 py-1 text-[11px] font-semibold text-primary-foreground"
                    >
                      Open WhatsApp
                    </a>
                  )}
                </div>
              )}
            </div>

            <div className="mt-7 flex flex-wrap gap-3">
              {invoiceOrder && (
                <OrderInvoiceButton
                  order={invoiceOrder}
                  label="View / Download Invoice"
                  className="inline-flex items-center gap-1.5 rounded-full border border-ink-foreground px-5 py-2.5 text-sm font-semibold text-ink-foreground hover:bg-ink-foreground hover:text-ink"
                />
              )}
              <Link
                to="/account/orders"
                className="inline-flex items-center justify-center rounded-full bg-ink-foreground px-5 py-2.5 text-sm font-semibold text-ink"
              >
                Track in My Orders
              </Link>
              <Link
                to="/products"
                className="inline-flex items-center justify-center rounded-full border border-ink-line px-5 py-2.5 text-sm font-semibold text-ink-foreground"
              >
                Continue shopping
              </Link>
            </div>
          </div>
        </section>
      </Page>
    );
  }

  return (
    <Page>
      <section className="flex min-h-[70vh] items-center justify-center bg-ink px-6 py-20 text-ink-foreground">
        <div className="w-full max-w-md text-center">
          {!checked ? (
            <>
              <Loader2 className="mx-auto h-10 w-10 animate-spin text-primary" />
              <h1 className="mt-6 font-display text-3xl font-bold">Redirecting to secure payment…</h1>
              <p className="mt-3 text-sm text-ink-muted">Please don't refresh or press back.</p>
            </>
          ) : !pending ? (
            <>
              <Lock className="mx-auto h-10 w-10 text-primary" />
              <h1 className="mt-6 font-display text-3xl font-bold">Nothing to pay</h1>
              <p className="mt-3 text-sm text-ink-muted">Start a new order from the cart.</p>
              <div className="mt-4">
                <Link to="/cart" className="text-xs text-ink-muted underline">
                  Back to cart
                </Link>
              </div>
            </>
          ) : phase === "starting" || phase === "paying" ? (
            <>
              <Loader2 className="mx-auto h-10 w-10 animate-spin text-primary" />
              <h1 className="mt-6 font-display text-3xl font-bold">
                {phase === "paying" ? "Complete your payment…" : "Redirecting to secure payment…"}
              </h1>
              <p className="mt-3 text-sm text-ink-muted">
                Please don't refresh or press back.
                {pending && (
                  <>
                    {" "}
                    Paying {formatPrice(pending.total)} by {pending.method}.
                  </>
                )}
              </p>
              <div className="mx-auto mt-8 h-1 w-48 overflow-hidden rounded-full bg-ink-soft">
                <div className="h-full w-1/2 animate-pulse rounded-full bg-primary" />
              </div>
              {pending?.whatsappOptIn && (
                <p className="mt-4 text-xs text-ink-muted">
                  WhatsApp summary opted in ({pending.address.phone})
                  {waState === "sent" ? " · sent." : "."}
                </p>
              )}
              <p className="mt-6 inline-flex items-center gap-1.5 text-xs text-ink-muted">
                <Lock className="h-3.5 w-3.5" /> Encrypted, secure checkout
              </p>
            </>
          ) : phase === "success" ? (
            <>
              <CheckCircle2 className="mx-auto h-12 w-12 text-green-500" />
              <h1 className="mt-6 font-display text-3xl font-bold">Payment received!</h1>
              <p className="mt-3 text-sm text-ink-muted">
                Thank you{pending?.address.name ? `, ${pending.address.name}` : ""} — your order{" "}
                {pending?.orderRef ? <span className="font-semibold">#{pending.orderRef}</span> : null} is confirmed. We'll
                begin preparing it right away{pending ? ` and message ${pending.address.phone ?? "you"} if needed` : ""}.
              </p>
              {emailAutoSent && pending?.email && (
                <p className="mt-2 text-xs text-ink-muted">A confirmation email was sent to {pending.email}.</p>
              )}
              <div className="mt-8 flex flex-col items-center gap-3">
                {invoiceOrder && (
                  <OrderInvoiceButton
                    order={invoiceOrder}
                    label="View / Download Invoice"
                    className="inline-flex items-center gap-1.5 rounded-full border border-ink-foreground px-5 py-2.5 text-sm font-semibold text-ink-foreground hover:bg-ink-foreground hover:text-ink"
                  />
                )}
                <Link
                  to="/products"
                  className="inline-flex items-center rounded-full bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground"
                >
                  Continue shopping
                </Link>
                <Link to="/account/orders" className="text-xs text-ink-muted underline">
                  Track in My Orders
                </Link>
              </div>
            </>
          ) : phase === "failed" ? (
            <>
              <Lock className="mx-auto h-10 w-10 text-primary" />
              <h1 className="mt-6 font-display text-3xl font-bold">{message || "Payment didn't complete"}</h1>
              <p className="mt-3 text-sm text-ink-muted">
                Your order {pending?.orderRef ? `#${pending.orderRef} ` : ""}is saved. You can retry now or finish on
                WhatsApp.
              </p>
              <div className="mt-8 flex flex-col items-center gap-3">
                {s.whatsapp && (
                  <a
                    href={waHref(s.whatsapp, summary)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-2 rounded-full bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground"
                  >
                    <MessageCircle className="h-4 w-4" /> Complete on WhatsApp
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => window.location.reload()}
                  className="rounded-full border border-current px-6 py-3 text-sm font-semibold"
                >
                  Retry payment
                </button>
                <div className="mt-2 flex gap-4 text-xs text-ink-muted">
                  <Link to="/account/orders" className="underline">
                    View in My Orders
                  </Link>
                  <Link to="/cart" className="underline">
                    Back to cart
                  </Link>
                </div>
              </div>
            </>
          ) : (
            <>
              <Lock className="mx-auto h-10 w-10 text-primary" />
              <h1 className="mt-6 font-display text-3xl font-bold">Nothing to pay</h1>
              <p className="mt-3 text-sm text-ink-muted">Start a new order from the cart.</p>
              <div className="mt-4">
                <Link to="/cart" className="text-xs text-ink-muted underline">
                  Back to cart
                </Link>
              </div>
            </>
          )}
        </div>
      </section>
    </Page>
  );
}
