import { describe, expect, it } from "vitest";
import { checkoutSubmissionSchema } from "@/lib/account";
import { shop } from "@/lib/shop";

describe("cart colour & variant tracking", () => {
  it("keeps distinct cart lines when the same product is added in different colours", () => {
    shop.clearCart();
    shop.add("stack-lamp", 1, "Large", undefined, "Warm Terracotta");
    shop.add("stack-lamp", 2, "Large", undefined, "Cobalt Blue");
    shop.add("stack-lamp", 1, "Large", undefined, "Warm Terracotta");

    const raw = JSON.parse(window.localStorage.getItem("ll-shop-v1") ?? "{}") as {
      cart: Array<{ slug: string; qty: number; colour?: string; variant?: string }>;
    };

    expect(raw.cart).toHaveLength(2);
    expect(raw.cart[0]).toMatchObject({
      slug: "stack-lamp",
      qty: 2,
      colour: "Warm Terracotta",
      variant: "Large",
    });
    expect(raw.cart[1]).toMatchObject({
      slug: "stack-lamp",
      qty: 2,
      colour: "Cobalt Blue",
      variant: "Large",
    });
    shop.clearCart();
  });
});

describe("checkout schema & order notifications", () => {
  const shippingAddress = {
    label: "Delivery",
    name: "Rohan Sharma",
    phone: "9876543210",
    line1: "42 Indiranagar 100ft Rd",
    line2: "Opp Metro",
    city: "Bengaluru",
    state: "Karnataka",
    pin: "560038",
  };

  it("validates shipping + separate billing address and colour/variant item specs", () => {
    const parsed = checkoutSubmissionSchema.safeParse({
      email: "rohan@example.com",
      shippingAddress,
      billingSameAsShipping: false,
      billingAddress: {
        label: "Billing",
        name: "Studio Loop Pvt Ltd",
        phone: "9876543210",
        line1: "99 MG Road",
        line2: "",
        city: "Bengaluru",
        state: "Karnataka",
        pin: "560001",
        gstin: "29ABCDE1234F1Z5",
      },
      paymentMethod: "Cash on delivery (COD)",
      whatsappOptIn: true,
      subtotal: 3499,
      discount: 0,
      shipping: 0,
      total: 3499,
      items: [
        {
          slug: "stack-lamp",
          name: "Stack Lamp",
          qty: 1,
          price: 3499,
          colour: "Warm Terracotta",
          variant: "Large (32 cm)",
          engraving: { text: "R & A", remarks: "Serif" },
        },
      ],
    });
    expect(parsed.success).toBe(true);
  });

  it("creates persisted order and unread admin notification with colour, variant, shipping & billing", async () => {
    const srv = await import("@/lib/orders.server");
    const created = await srv.createServerOrder({
      email: "rohan@example.com",
      shippingAddress,
      billingSameAsShipping: false,
      billingAddress: {
        label: "Billing",
        name: "Studio Loop Pvt Ltd",
        phone: "9876543210",
        line1: "99 MG Road",
        line2: "",
        city: "Bengaluru",
        state: "Karnataka",
        pin: "560001",
      },
      paymentMethod: "Cash on delivery (COD)",
      whatsappOptIn: true,
      subtotal: 3499,
      discount: 0,
      shipping: 0,
      total: 3499,
      items: [
        {
          slug: "stack-lamp",
          name: "Stack Lamp",
          qty: 1,
          price: 3499,
          colour: "Warm Terracotta",
          variant: "Large (32 cm)",
        },
      ],
    });

    expect(created.order.payment_status).toBe("cod_pending");
    expect(created.order.billing_same_as_shipping).toBe(false);
    expect(created.order.billing_address?.name).toBe("Studio Loop Pvt Ltd");
    expect(created.order.items[0]?.colour).toBe("Warm Terracotta");
    expect(created.order.items[0]?.variant).toBe("Large (32 cm)");
    expect(created.notification.title).toContain(created.order.number);

    const feed = srv.listServerNotifications();
    expect(feed.unreadCount).toBeGreaterThanOrEqual(1);
    expect(feed.notifications[0]?.summary).toContain("Warm Terracotta");

    srv.markAllServerNotificationsRead();
    expect(srv.listServerNotifications().unreadCount).toBe(0);
  });
});
