import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Banknote, CreditCard, Landmark, Loader2, MessageCircle, Smartphone, Wallet } from "lucide-react";
import { Page } from "@/components/site";
import { supabase } from "@/integrations/supabase/client";
import { addressSchema, checkoutSubmissionSchema, fieldValue } from "@/lib/account";
import { unitPrice } from "@/lib/catalog";
import { checkCoupon } from "@/lib/coupons";
import { formatPrice } from "@/lib/currency";
import { describeEngraving } from "@/lib/engraving";
import { persistOrderToFirestore, waitForFirebaseAuth } from "@/lib/firebase";
import { submitCheckoutOrder } from "@/lib/orders.functions";
import { cartTotals } from "@/lib/pricing";
import { useShop } from "@/lib/shop";
import { useSite } from "@/lib/site";

export const Route = createFileRoute("/checkout")({
  validateSearch: (s: Record<string, unknown>): { coupon?: string } =>
    typeof s["coupon"] === "string" ? { coupon: s["coupon"] } : {},
  head: () => ({
    meta: [
      { title: "Checkout — Layer & Loop" },
      { name: "description", content: "Enter delivery details and pay for your Layer & Loop order." },
      { property: "og:title", content: "Checkout — Layer & Loop" },
      { property: "og:description", content: "Secure checkout for Layer & Loop objects." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Checkout,
});

const COD_METHOD = "Cash on delivery (COD)";
const METHODS = [
  { id: "UPI", Icon: Smartphone },
  { id: "Card", Icon: CreditCard },
  { id: "Net banking", Icon: Landmark },
  { id: "Wallet", Icon: Wallet },
  { id: COD_METHOD, Icon: Banknote },
];
const input = "mt-1.5 w-full rounded-md border border-border bg-background px-3 py-2.5 text-sm";
const label = "block text-xs uppercase tracking-widest text-muted-foreground";
const KEYS = ["name", "phone", "line1", "line2", "city", "state", "pin"] as const;
const CHECKOUT_KEY = "ll-checkout";

function Checkout() {
  const { coupon } = Route.useSearch();
  const navigate = useNavigate();
  const { cart } = useShop();
  const site = useSite();
  const [method, setMethod] = useState("UPI");
  const [whatsappOptIn, setWhatsappOptIn] = useState(false);
  const [billingSame, setBillingSame] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const lines = cart.flatMap((c) => {
    const p = site.bySlug(c.slug);
    return p ? [{ ...c, p }] : [];
  });
  const sub = lines.reduce((s, l) => s + unitPrice(l.p, l.variant, l.engraving) * l.qty, 0);
  const cq = useQuery({
    queryKey: ["coupon", coupon, sub],
    enabled: !!coupon,
    queryFn: () => checkCoupon(coupon!, sub),
  });
  const t = cartTotals(sub, cq.data?.ok ? cq.data.discount : 0);
  const session = useQuery({
    queryKey: ["checkout-user"],
    queryFn: async () => {
      const sbUser = (await supabase.auth.getUser()).data.user;
      if (sbUser) return { id: sbUser.id, email: sbUser.email ?? "" };
      const fbUser = await waitForFirebaseAuth();
      if (fbUser) return { id: fbUser.uid, email: fbUser.email ?? "" };
      return null;
    },
  });
  const saved = useQuery({
    queryKey: ["addresses"],
    enabled: !!session.data,
    queryFn: async () =>
      (await supabase.from("addresses").select("*").order("is_default", { ascending: false })).data ??
      [],
  });
  const def = saved.data?.[0];
  const isCod = method === COD_METHOD;

  const pay = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (submitting) return;

    const fd = new FormData(e.currentTarget);
    const shippingParsed = addressSchema.safeParse({
      label: "Delivery",
      ...Object.fromEntries(KEYS.map((k) => [k, fieldValue(fd, k)])),
    });
    if (!shippingParsed.success) {
      toast.error(shippingParsed.error.issues[0]?.message ?? "Check your shipping address");
      return;
    }

    let billingAddress = { ...shippingParsed.data, label: "Billing" };
    if (!billingSame) {
      const billingParsed = addressSchema.safeParse({
        label: "Billing",
        name: fieldValue(fd, "billing_name"),
        phone: fieldValue(fd, "billing_phone"),
        line1: fieldValue(fd, "billing_line1"),
        line2: fieldValue(fd, "billing_line2"),
        city: fieldValue(fd, "billing_city"),
        state: fieldValue(fd, "billing_state"),
        pin: fieldValue(fd, "billing_pin"),
      });
      if (!billingParsed.success) {
        toast.error(billingParsed.error.issues[0]?.message ?? "Check your billing address");
        return;
      }
      const gstin = fieldValue(fd, "billing_gstin");
      billingAddress = {
        ...billingParsed.data,
        ...(gstin ? { gstin } : {}),
      };
    }

    const orderItems = lines.map((l) => ({
      slug: l.p.slug,
      name: l.p.name,
      qty: l.qty,
      price: unitPrice(l.p, l.variant, l.engraving),
      ...(l.colour ? { colour: l.colour } : {}),
      ...(l.variant ? { variant: l.variant } : {}),
      ...(l.engraving
        ? {
            engraving: {
              text: l.engraving.text.trim(),
              ...(l.engraving.remarks?.trim() ? { remarks: l.engraving.remarks.trim() } : {}),
            },
          }
        : {}),
      ...(l.p.image ? { image: l.p.image } : {}),
    }));

    const payloadParsed = checkoutSubmissionSchema.safeParse({
      ...(session.data?.id ? { userId: session.data.id } : {}),
      email: fieldValue(fd, "email"),
      shippingAddress: shippingParsed.data,
      billingSameAsShipping: billingSame,
      ...(!billingSame ? { billingAddress } : {}),
      paymentMethod: method,
      whatsappOptIn,
      ...(cq.data?.ok ? { couponCode: cq.data.code } : {}),
      subtotal: t.subtotal,
      discount: t.discount,
      shipping: t.shipping,
      total: t.total,
      items: orderItems,
    });

    if (!payloadParsed.success) {
      toast.error(payloadParsed.error.issues[0]?.message ?? "Please complete your contact details");
      return;
    }

    setSubmitting(true);
    try {
      const orderId = crypto.randomUUID();
      const orderRef = "LL-" + orderId.slice(0, 6).toUpperCase();
      const res = await submitCheckoutOrder({
        data: {
          ...payloadParsed.data,
          id: orderId,
          number: orderRef,
        },
      });

      // Mirror atomically to Cloud Firestore if signed in with verified Firebase account
      await persistOrderToFirestore(res.order).catch(() => false);

      sessionStorage.setItem(
        CHECKOUT_KEY,
        JSON.stringify({
          orderId: res.order.id,
          orderRef: res.order.number,
          address: res.order.address,
          billingAddress: res.order.billing_address,
          billingSameAsShipping: res.order.billing_same_as_shipping,
          email: res.order.customer_email,
          method,
          whatsappOptIn,
          total: t.total,
          subtotal: t.subtotal,
          discount: t.discount,
          shipping: t.shipping,
          coupon: cq.data?.ok ? cq.data.code : undefined,
          items: orderItems,
          customerChannels: res.customerChannels ?? [],
          emailProvider: res.delivery?.emailProvider ?? "none",
          whatsappProvider: res.delivery?.whatsappProvider ?? "none",
          createdAt: res.order.created_at,
        }),
      );
      navigate({ to: "/payment" });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't place order. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  if (lines.length === 0)
    return (
      <Page>
        <section className="mx-auto max-w-xl px-6 py-24 text-center">
          <p className="text-muted-foreground">Your cart is empty.</p>
          <Link
            to="/products"
            className="mt-6 inline-flex rounded-full border border-foreground px-6 py-3 text-sm font-semibold"
          >
            Browse objects
          </Link>
        </section>
      </Page>
    );

  return (
    <Page>
      <section className="mx-auto grid max-w-6xl gap-10 px-6 py-12 md:grid-cols-[1.5fr_1fr]">
        <form id="checkout" onSubmit={pay} key={def?.id ?? "blank"} className="space-y-8">
          <div>
            <h1 className="font-display text-3xl font-bold">Checkout</h1>
            {!session.data && (
              <p className="mt-2 text-sm text-muted-foreground">
                Checking out as guest.{" "}
                <Link to="/signin" className="underline">
                  Sign in
                </Link>{" "}
                to use saved addresses and track orders.
              </p>
            )}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <h2 className="font-display text-lg font-semibold sm:col-span-2">Shipping address</h2>
            <label className={label}>
              Full name
              <input name="name" defaultValue={def?.name} className={input} autoComplete="name" />
            </label>
            <label className={label}>
              Mobile number
              <input
                name="phone"
                defaultValue={def?.phone}
                inputMode="numeric"
                maxLength={10}
                className={input}
                autoComplete="tel-national"
              />
            </label>
            <label className={`${label} sm:col-span-2`}>
              Email (for invoice &amp; updates)
              <input
                name="email"
                type="email"
                defaultValue={session.data?.email ?? ""}
                className={input}
                autoComplete="email"
              />
            </label>
            <label className={`${label} sm:col-span-2`}>
              Address line 1
              <input
                name="line1"
                defaultValue={def?.line1}
                className={input}
                autoComplete="address-line1"
              />
            </label>
            <label className={`${label} sm:col-span-2`}>
              Address line 2 (optional)
              <input
                name="line2"
                defaultValue={def?.line2 ?? ""}
                className={input}
                autoComplete="address-line2"
              />
            </label>
            <label className={label}>
              City
              <input name="city" defaultValue={def?.city} className={input} />
            </label>
            <label className={label}>
              State
              <input name="state" defaultValue={def?.state} className={input} />
            </label>
            <label className={label}>
              PIN code
              <input
                name="pin"
                defaultValue={def?.pin}
                inputMode="numeric"
                maxLength={6}
                className={input}
              />
            </label>
          </div>

          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-lg font-semibold">Billing address</h2>
              <label className="flex cursor-pointer items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={billingSame}
                  onChange={(e) => setBillingSame(e.target.checked)}
                  className="h-4 w-4 accent-primary"
                />
                <span>Same as shipping address</span>
              </label>
            </div>
            {!billingSame && (
              <div className="grid gap-4 rounded-xl border border-border bg-card/40 p-4 sm:grid-cols-2">
                <label className={label}>
                  Billing name / Company
                  <input name="billing_name" className={input} />
                </label>
                <label className={label}>
                  Billing phone
                  <input
                    name="billing_phone"
                    inputMode="numeric"
                    maxLength={10}
                    className={input}
                  />
                </label>
                <label className={`${label} sm:col-span-2`}>
                  Billing address line 1
                  <input name="billing_line1" className={input} />
                </label>
                <label className={`${label} sm:col-span-2`}>
                  Billing address line 2 (optional)
                  <input name="billing_line2" className={input} />
                </label>
                <label className={label}>
                  City
                  <input name="billing_city" className={input} />
                </label>
                <label className={label}>
                  State
                  <input name="billing_state" className={input} />
                </label>
                <label className={label}>
                  PIN code
                  <input name="billing_pin" inputMode="numeric" maxLength={6} className={input} />
                </label>
                <label className={label}>
                  GSTIN (optional)
                  <input name="billing_gstin" maxLength={20} className={`${input} uppercase`} />
                </label>
              </div>
            )}
          </div>

          <div>
            <h2 className="font-display text-lg font-semibold">Payment method</h2>
            <div role="radiogroup" aria-label="Payment method" className="mt-3 grid gap-2 sm:grid-cols-2">
              {METHODS.map(({ id, Icon }) => (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={method === id}
                  onClick={() => setMethod(id)}
                  className={`flex items-center gap-3 rounded-lg border px-4 py-3 text-left text-sm transition-colors ${method === id ? "border-foreground bg-card font-medium" : "border-border hover:border-foreground/50"} ${id === COD_METHOD ? "sm:col-span-2" : ""}`}
                >
                  <Icon className="h-4 w-4 shrink-0 text-primary" />
                  <span>{id}</span>
                </button>
              ))}
            </div>
            {isCod && (
              <p className="mt-2.5 text-xs text-muted-foreground">
                Pay {formatPrice(t.total)} by cash or UPI when your parcel arrives.
              </p>
            )}
            <label className="mt-4 flex cursor-pointer items-start gap-3 rounded-lg border border-border bg-card/50 px-4 py-3 text-sm">
              <input
                type="checkbox"
                checked={whatsappOptIn}
                onChange={(e) => setWhatsappOptIn(e.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 accent-primary"
              />
              <span className="flex-1">
                <span className="flex items-center gap-1.5 font-medium">
                  <MessageCircle className="h-3.5 w-3.5 text-primary" /> Send my order summary on WhatsApp
                </span>
                <span className="mt-0.5 block text-xs text-muted-foreground">
                  Optional for every payment method — get your itemised confirmation and updates on the mobile number entered above.
                </span>
              </span>
            </label>
          </div>
        </form>

        <aside className="h-fit rounded-2xl bg-card p-6 md:sticky md:top-6">
          <p className="font-display text-lg font-semibold">Order summary</p>
          <ul className="mt-4 space-y-3 text-sm">
            {lines.map((l) => (
              <li
                key={l.slug + (l.colour ?? "") + (l.variant ?? "") + (l.engraving?.text ?? "")}
                className="flex justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="font-medium">
                    {l.p.name} × {l.qty}
                  </p>
                  {(l.colour || l.variant) && (
                    <p className="text-xs text-muted-foreground">
                      {[l.colour, l.variant].filter(Boolean).join(" · ")}
                    </p>
                  )}
                  {l.engraving && (
                    <p className="text-xs text-muted-foreground">{describeEngraving(l.engraving)}</p>
                  )}
                </div>
                <span className="shrink-0 tabular-nums">
                  {formatPrice(unitPrice(l.p, l.variant, l.engraving) * l.qty)}
                </span>
              </li>
            ))}
          </ul>
          <div className="mt-5 space-y-1.5 border-t border-border pt-4 text-sm">
            <div className="flex justify-between">
              <span>Subtotal</span>
              <span className="tabular-nums">{formatPrice(t.subtotal)}</span>
            </div>
            {t.discount > 0 && (
              <div className="flex justify-between text-primary">
                <span>Discount</span>
                <span className="tabular-nums">− {formatPrice(t.discount)}</span>
              </div>
            )}
            <div className="flex justify-between">
              <span>Shipping</span>
              <span>{t.shipping === 0 ? "Free" : formatPrice(t.shipping)}</span>
            </div>
          </div>
          <div className="mt-4 flex justify-between border-t border-border pt-4 font-display text-lg font-semibold">
            <span>Total</span>
            <span className="tabular-nums">{formatPrice(t.total)}</span>
          </div>
          <button
            form="checkout"
            disabled={submitting}
            className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-full bg-primary py-3.5 text-sm font-semibold text-primary-foreground disabled:opacity-60"
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" /> Placing order…
              </>
            ) : isCod ? (
              `Place COD order · ${formatPrice(t.total)}`
            ) : (
              `Pay now · ${formatPrice(t.total)}`
            )}
          </button>
        </aside>
      </section>
    </Page>
  );
}
