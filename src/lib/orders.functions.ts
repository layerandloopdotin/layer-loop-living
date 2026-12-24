import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { Database } from "@/integrations/supabase/types";
import {
  ALL_STATUSES,
  afterSalesRequestSchema,
  cancelOrderSchema,
  checkoutSubmissionSchema,
  decideAfterSalesSchema,
  webhookUrlSchema,
  type OrderAddress,
  type OrderItem,
  type OrderRecord,
} from "@/lib/account";

export const submitCheckoutOrder = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    checkoutSubmissionSchema
      .extend({
        id: z.string().max(128).optional(),
        number: z.string().max(40).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    const [{ createServerOrder }, { authenticateSignedInCustomer, hasSupabaseServerConfig }] =
      await Promise.all([
        import("@/lib/orders.server"),
        import("@/lib/admin-session.server"),
      ]);

    const caller = await authenticateSignedInCustomer().catch(() => null);
    const effectiveUserId = caller?.uid ?? (data.userId?.trim() || undefined);

    const billingAddress: OrderAddress = data.billingSameAsShipping
      ? { ...data.shippingAddress, label: "Billing" }
      : {
          ...(data.billingAddress ?? data.shippingAddress),
          label: "Billing",
        };

    const cleanItems: OrderItem[] = data.items.map((it) => ({
      slug: it.slug,
      name: it.name,
      qty: it.qty,
      price: it.price,
      ...(it.colour ? { colour: it.colour } : {}),
      ...(it.variant ? { variant: it.variant } : {}),
      ...(it.engraving
        ? {
            engraving: {
              text: it.engraving.text,
              ...(it.engraving.remarks ? { remarks: it.engraving.remarks } : {}),
            },
          }
        : {}),
      ...(it.image ? { image: it.image } : {}),
    }));

    const result = await createServerOrder({
      ...(data.id ? { id: data.id } : {}),
      ...(data.number ? { number: data.number } : {}),
      ...(effectiveUserId ? { userId: effectiveUserId } : {}),
      email: data.email,
      shippingAddress: data.shippingAddress,
      billingSameAsShipping: data.billingSameAsShipping,
      billingAddress,
      paymentMethod: data.paymentMethod,
      whatsappOptIn: data.whatsappOptIn,
      ...(data.couponCode ? { couponCode: data.couponCode } : {}),
      subtotal: data.subtotal,
      discount: data.discount,
      shipping: data.shipping,
      total: data.total,
      items: cleanItems,
    });

    if (
      hasSupabaseServerConfig() &&
      effectiveUserId &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(effectiveUserId)
    ) {
      try {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        await supabaseAdmin.from("orders").insert({
          id: result.order.id,
          number: result.order.number,
          user_id: effectiveUserId,
          items: result.order.items,
          address: {
            shipping: result.order.address,
            billing: result.order.billing_address,
            billing_same_as_shipping: result.order.billing_same_as_shipping,
            customer_email: result.order.customer_email,
          },
          subtotal: result.order.subtotal,
          discount: result.order.discount,
          shipping: result.order.shipping,
          total: result.order.total,
          coupon_code: result.order.coupon_code,
          payment_label: result.order.payment_label,
          status: result.order.status,
        });
      } catch (err) {
        console.warn("[orders.functions] Optional Supabase order mirror skipped:", err);
      }
    }

    return result;
  });

export const listAdminOrders = createServerFn({ method: "GET" }).handler(async () => {
  const [{ authenticateAdminCaller, hasSupabaseServerConfig }, { listServerOrders }] =
    await Promise.all([import("@/lib/admin-session.server"), import("@/lib/orders.server")]);
  await authenticateAdminCaller();
  const serverOrders = listServerOrders();

  if (!hasSupabaseServerConfig()) return serverOrders;

  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data } = await supabaseAdmin
      .from("orders")
      .select("*, order_events(status, note, created_at)")
      .order("created_at", { ascending: false });
    if (!data?.length) return serverOrders;

    const seen = new Set(serverOrders.map((o) => o.id));
    const merged: OrderRecord[] = [...serverOrders];
    for (const row of data) {
      if (seen.has(row.id)) continue;
      const addrObj = (row.address ?? {}) as Record<string, unknown>;
      const shippingAddr =
        (addrObj["shipping"] as OrderAddress | undefined) ??
        (addrObj["line1"] ? (addrObj as unknown as OrderAddress) : null);
      const billingAddr = (addrObj["billing"] as OrderAddress | undefined) ?? shippingAddr;
      merged.push({
        id: row.id,
        number: row.number,
        user_id: row.user_id,
        customer_email:
          typeof addrObj["customer_email"] === "string" ? addrObj["customer_email"] : "",
        customer_name: shippingAddr?.name ?? "",
        customer_phone: shippingAddr?.phone ?? "",
        items: (row.items as OrderItem[]) ?? [],
        address: shippingAddr,
        billing_address: billingAddr,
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
        payment_status:
          row.payment_label?.toLowerCase().includes("cod") ||
          row.payment_label?.toLowerCase().includes("cash")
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
        order_events: Array.isArray(row.order_events)
          ? (row.order_events as NonNullable<OrderRecord["order_events"]>)
          : [],
      });
    }
    return merged.sort((a, b) => b.created_at.localeCompare(a.created_at));
  } catch {
    return serverOrders;
  }
});

export const updateAdminOrder = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z
      .object({
        id: z.string().min(1).max(128),
        status: z
          .string()
          .refine((s) => ALL_STATUSES.includes(s), "Invalid status")
          .optional(),
        confirmed_at: z.string().max(60).nullable().optional(),
        courier: z.string().max(80).nullable().optional(),
        awb: z.string().max(80).nullable().optional(),
        invoice_url: z.string().max(500).nullable().optional(),
        note: z.string().max(500).nullable().optional(),
        payment_status: z.enum(["cod_pending", "awaiting_payment", "paid"]).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    const [{ authenticateAdminCaller, hasSupabaseServerConfig }, { updateServerOrder }] =
      await Promise.all([import("@/lib/admin-session.server"), import("@/lib/orders.server")]);
    await authenticateAdminCaller();
    const { id, ...rawPatch } = data;
    const patch: Parameters<typeof updateServerOrder>[1] = {
      ...(rawPatch.status !== undefined ? { status: rawPatch.status } : {}),
      ...(rawPatch.confirmed_at !== undefined ? { confirmed_at: rawPatch.confirmed_at } : {}),
      ...(rawPatch.courier !== undefined ? { courier: rawPatch.courier } : {}),
      ...(rawPatch.awb !== undefined ? { awb: rawPatch.awb } : {}),
      ...(rawPatch.invoice_url !== undefined ? { invoice_url: rawPatch.invoice_url } : {}),
      ...(rawPatch.note !== undefined ? { note: rawPatch.note } : {}),
      ...(rawPatch.payment_status !== undefined ? { payment_status: rawPatch.payment_status } : {}),
    };
    const updated = await updateServerOrder(id, patch);

    if (hasSupabaseServerConfig()) {
      try {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const sbPatch: Database["public"]["Tables"]["orders"]["Update"] = {};
        if (patch.status !== undefined) sbPatch.status = patch.status;
        if (patch.confirmed_at !== undefined) sbPatch.confirmed_at = patch.confirmed_at;
        if (patch.courier !== undefined) sbPatch.courier = patch.courier;
        if (patch.awb !== undefined) sbPatch.awb = patch.awb;
        if (patch.invoice_url !== undefined) sbPatch.invoice_url = patch.invoice_url;
        if (patch.note !== undefined) sbPatch.note = patch.note;
        if (Object.keys(sbPatch).length > 0) {
          await supabaseAdmin.from("orders").update(sbPatch).eq("id", id);
        }
      } catch {
        /* ignore optional mirror failure */
      }
    }

    return { ok: true, order: updated };
  });

export const cancelCustomerOrder = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => cancelOrderSchema.parse(input))
  .handler(async ({ data }) => {
    const [{ authenticateSignedInCustomer, authenticateAdminCaller }, { getServerOrderById, cancelServerOrder }] =
      await Promise.all([import("@/lib/admin-session.server"), import("@/lib/orders.server")]);
    const caller = await authenticateSignedInCustomer();
    if (!caller) throw new Error("Sign in required.");
    const existing = getServerOrderById(data.id);
    if (!existing) throw new Error("Order not found on server.");
    const isAdmin = await authenticateAdminCaller().then(() => true, () => false);
    const isOwner =
      existing.user_id === caller.uid ||
      Boolean(caller.email && existing.customer_email.toLowerCase() === caller.email.toLowerCase());
    if (!isOwner && !isAdmin) throw new Error("You cannot cancel this order.");

    const updated = await cancelServerOrder({
      id: data.id,
      cancelledBy: isOwner ? "customer" : "admin",
      reason: data.reason,
      ...(data.comment ? { comment: data.comment } : {}),
    });
    return { ok: true, order: updated };
  });

export const submitAfterSalesRequest = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => afterSalesRequestSchema.parse(input))
  .handler(async ({ data }) => {
    const [{ authenticateSignedInCustomer, authenticateAdminCaller }, { getServerOrderById, submitServerAfterSalesRequest }] =
      await Promise.all([import("@/lib/admin-session.server"), import("@/lib/orders.server")]);
    const caller = await authenticateSignedInCustomer();
    if (!caller) throw new Error("Sign in required.");
    const existing = getServerOrderById(data.orderId);
    if (!existing) throw new Error("Order not found on server.");
    const isAdmin = await authenticateAdminCaller().then(() => true, () => false);
    const isOwner =
      existing.user_id === caller.uid ||
      Boolean(caller.email && existing.customer_email.toLowerCase() === caller.email.toLowerCase());
    if (!isOwner && !isAdmin) throw new Error("You cannot submit a request for this order.");

    const updated = await submitServerAfterSalesRequest({
      orderId: data.orderId,
      kind: data.kind,
      reason: data.reason,
      comment: data.comment,
      item_names: data.item_names,
      media: data.media,
    });
    return { ok: true, order: updated };
  });

export const decideAfterSalesRequest = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => decideAfterSalesSchema.parse(input))
  .handler(async ({ data }) => {
    const [{ authenticateAdminCaller }, { decideServerAfterSalesRequest }] = await Promise.all([
      import("@/lib/admin-session.server"),
      import("@/lib/orders.server"),
    ]);
    const admin = await authenticateAdminCaller();
    const decidedBy =
      admin.kind === "firebase-owner"
        ? admin.email
        : admin.kind === "local-admin"
          ? admin.username
          : (admin.email ?? "admin");
    const updated = await decideServerAfterSalesRequest({
      orderId: data.orderId,
      decision: data.decision,
      ...(data.admin_note ? { admin_note: data.admin_note } : {}),
      decidedBy,
    });
    return { ok: true, order: updated };
  });

export const createManualAdminOrder = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z
      .object({
        customerName: z.string().trim().min(1).max(100),
        customerEmail: z.string().trim().email().max(255),
        customerPhone: z.string().trim().regex(/^[6-9]\d{9}$/),
        slug: z.string().trim().min(1).max(120),
        name: z.string().trim().min(1).max(160),
        qty: z.number().int().min(1).max(20),
        price: z.number().nonnegative(),
        colour: z.string().trim().max(80).optional(),
        variant: z.string().trim().max(120).optional(),
        image: z.string().max(500).optional(),
        paymentLabel: z.string().trim().max(60).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    const [{ authenticateAdminCaller }, { createServerOrder }] = await Promise.all([
      import("@/lib/admin-session.server"),
      import("@/lib/orders.server"),
    ]);
    await authenticateAdminCaller();
    const total = data.price * data.qty;
    return createServerOrder({
      email: data.customerEmail,
      shippingAddress: {
        label: "Delivery",
        name: data.customerName,
        phone: data.customerPhone,
        line1: "Manual studio order",
        line2: "",
        city: "Bengaluru",
        state: "Karnataka",
        pin: "560001",
      },
      billingSameAsShipping: true,
      paymentMethod: data.paymentLabel || "UPI",
      whatsappOptIn: false,
      subtotal: total,
      discount: 0,
      shipping: 0,
      total,
      items: [
        {
          slug: data.slug,
          name: data.name,
          qty: data.qty,
          price: data.price,
          ...(data.colour ? { colour: data.colour } : {}),
          ...(data.variant ? { variant: data.variant } : {}),
          ...(data.image ? { image: data.image } : {}),
        },
      ],
    });
  });

export const listAdminNotifications = createServerFn({ method: "GET" }).handler(async () => {
  const [{ authenticateAdminCaller }, { listServerNotifications }] = await Promise.all([
    import("@/lib/admin-session.server"),
    import("@/lib/orders.server"),
  ]);
  await authenticateAdminCaller();
  return listServerNotifications();
});

export const markAdminNotificationsRead = createServerFn({ method: "POST" }).handler(async () => {
  const [{ authenticateAdminCaller, hasSupabaseServerConfig }, { markAllServerNotificationsRead }] =
    await Promise.all([import("@/lib/admin-session.server"), import("@/lib/orders.server")]);
  await authenticateAdminCaller();
  const res = markAllServerNotificationsRead();
  if (hasSupabaseServerConfig()) {
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      await supabaseAdmin
        .from("admin_notifications")
        .update({ read_at: new Date().toISOString() })
        .is("read_at", null);
    } catch {
      /* ignore */
    }
  }
  return res;
});

export const saveAdminAlertSettings = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z
      .object({
        notify_email: z.string().trim().max(255),
        notify_whatsapp: z.string().trim().max(20),
        webhook_url: webhookUrlSchema.default(""),
        email_on: z.boolean(),
        whatsapp_on: z.boolean(),
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    const [{ authenticateAdminCaller, hasSupabaseServerConfig }, { saveServerAlertSettings }] =
      await Promise.all([import("@/lib/admin-session.server"), import("@/lib/orders.server")]);
    await authenticateAdminCaller();
    const saved = await saveServerAlertSettings(data);
    if (hasSupabaseServerConfig()) {
      try {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        await supabaseAdmin.from("admin_settings").upsert({
          id: true,
          notify_email: saved.notify_email || null,
          notify_whatsapp: saved.notify_whatsapp || null,
          email_on: saved.email_on,
          whatsapp_on: saved.whatsapp_on,
        });
      } catch {
        /* ignore */
      }
    }
    return saved;
  });

export const sendAdminTestAlert = createServerFn({ method: "POST" }).handler(async () => {
  const [{ authenticateAdminCaller }, { triggerServerTestAlert }] = await Promise.all([
    import("@/lib/admin-session.server"),
    import("@/lib/orders.server"),
  ]);
  await authenticateAdminCaller();
  return triggerServerTestAlert();
});

export const listCustomerOrders = createServerFn({ method: "GET" }).handler(async () => {
  const [{ authenticateSignedInCustomer }, { listServerOrdersForCustomer }] = await Promise.all([
    import("@/lib/admin-session.server"),
    import("@/lib/orders.server"),
  ]);
  const caller = await authenticateSignedInCustomer();
  if (!caller) return [];
  return listServerOrdersForCustomer(caller.uid, caller.email);
});

export const getCustomerOrder = createServerFn({ method: "GET" })
  .inputValidator((input: unknown) => z.object({ id: z.string().min(1).max(128) }).parse(input))
  .handler(async ({ data }) => {
    const [{ authenticateSignedInCustomer }, { getServerOrderById }] = await Promise.all([
      import("@/lib/admin-session.server"),
      import("@/lib/orders.server"),
    ]);
    const caller = await authenticateSignedInCustomer();
    if (!caller) return null;
    const order = getServerOrderById(data.id);
    if (!order) return null;
    const isOwner =
      order.user_id === caller.uid ||
      (caller.email && order.customer_email.toLowerCase() === caller.email);
    return isOwner ? order : null;
  });
