import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { CheckCircle2, Loader2, Lock, MessageCircle } from "lucide-react";
import { Page } from "@/components/site";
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

type PendingAddr = {
  name: string;
  phone?: string;
  line1?: string;
  line2?: string;
  city: string;
  state?: string;
  pin: string;
  gstin?: string;
};

type Pending = {
  orderId?: string;
  orderRef?: string;
  email?: string;
  method: string;
  whatsappOptIn?: boolean;
  total: number;
  billingSameAsShipping?: boolean;
  address: PendingAddr;
  billingAddress?: PendingAddr;
  items: {
    name: string;
    qty: number;
    colour?: string;
    variant?: string;
    engraving?: { text: string; remarks?: string };
  }[];
};

function Pay() {
  const s = useSite().content("settings");
  const [pending, setPending] = useState<Pending | null>(null);
  const [phase, setPhase] = useState<"redirecting" | "unavailable">("redirecting");
  const [waState, setWaState] = useState<"idle" | "sending" | "sent" | "manual">("idle");
  const dispatched = useRef(false);

  const buildSummary = (p: Pending) => {
    const refPart = p.orderRef ? ` (${p.orderRef})` : "";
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
    if (loaded?.method === "Cash on delivery (COD)") {
      shop.clearCart();
    }
    if (loaded?.whatsappOptIn && loaded.address?.phone && !dispatched.current) {
      dispatched.current = true;
      setWaState("sending");
      sendCustomerWhatsappSummary({
        data: { phone: loaded.address.phone, summary: buildSummary(loaded) },
      })
        .then((res) => setWaState(res.sent ? "sent" : "manual"))
        .catch(() => setWaState("manual"));
    }
    if (loaded?.method === "Cash on delivery (COD)") return;
    // Online gateway handoff falls back cleanly to WhatsApp link while gateway keys are pending.
    const id = setTimeout(() => setPhase("unavailable"), 2200);
    return () => clearTimeout(id);
  }, []);

  const summary = pending ? buildSummary(pending) : "Hi! I'd like to complete my order.";
  const isCod = pending?.method === "Cash on delivery (COD)";

  if (isCod && pending) {
    return (
      <Page>
        <section className="flex min-h-[70vh] items-center justify-center bg-ink px-6 py-16 text-ink-foreground">
          <div className="w-full max-w-lg rounded-2xl border border-ink-line bg-ink-soft p-6 md:p-8">
            <CheckCircle2 className="h-10 w-10 text-primary" />
            <p className="mt-4 text-xs font-bold uppercase tracking-[0.22em] text-primary">
              Cash on delivery confirmed
            </p>
            <h1 className="mt-2 font-display text-3xl font-bold">Order received</h1>
            <p className="mt-2 text-sm text-ink-muted">
              {pending.orderRef && (
                <>
                  Reference <span className="font-semibold text-ink-foreground">{pending.orderRef}</span> ·{" "}
                </>
              )}
              Pay <span className="font-semibold tabular-nums text-ink-foreground">{formatPrice(pending.total)}</span> on delivery.
            </p>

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

            {pending.whatsappOptIn && (
              <div className="mt-5 rounded-xl border border-ink-line bg-ink p-4 text-xs">
                <p className="flex items-center gap-1.5 font-semibold text-ink-foreground">
                  <MessageCircle className="h-3.5 w-3.5 text-primary" /> WhatsApp order summary
                </p>
                <p className="mt-1 text-ink-muted">
                  {waState === "sent"
                    ? `Sent automatically to ${pending.address.phone}.`
                    : "Tap below to open your ready-to-send order summary on WhatsApp."}
                </p>
                {s.whatsapp && (
                  <a
                    href={waHref(s.whatsapp, summary)}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-3 inline-flex items-center gap-2 rounded-full bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground"
                  >
                    <MessageCircle className="h-3.5 w-3.5" /> Open WhatsApp summary
                  </a>
                )}
              </div>
            )}

            <div className="mt-7 flex flex-wrap gap-3">
              <Link
                to="/products"
                className="inline-flex items-center justify-center rounded-full bg-ink-foreground px-5 py-2.5 text-sm font-semibold text-ink"
              >
                Continue shopping
              </Link>
              <Link
                to="/account/orders"
                className="inline-flex items-center justify-center rounded-full border border-ink-line px-5 py-2.5 text-sm font-semibold text-ink-foreground"
              >
                View orders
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
          {phase === "redirecting" ? (
            <>
              <Loader2 className="mx-auto h-10 w-10 animate-spin text-primary" />
              <h1 className="mt-6 font-display text-3xl font-bold">Redirecting to secure payment…</h1>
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
          ) : (
            <>
              <Lock className="mx-auto h-10 w-10 text-primary" />
              <h1 className="mt-6 font-display text-3xl font-bold">Online payment opens soon</h1>
              <p className="mt-3 text-sm text-ink-muted">
                Your order {pending?.orderRef ? `#${pending.orderRef} ` : ""}has been logged with our studio. Send us your order on WhatsApp and we'll share a secure payment link right away.
              </p>
              {pending?.whatsappOptIn && (
                <p className="mt-3 text-xs text-ink-foreground/85">
                  {waState === "sent"
                    ? `Your WhatsApp order summary has been sent to ${pending.address.phone}.`
                    : "Your WhatsApp order summary is pre-filled below."}
                </p>
              )}
              {s.whatsapp && (
                <a
                  href={waHref(s.whatsapp, summary)}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-8 inline-flex items-center gap-2 rounded-full bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground"
                >
                  <MessageCircle className="h-4 w-4" /> Complete on WhatsApp
                </a>
              )}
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
