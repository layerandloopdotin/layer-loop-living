import { describe, expect, it } from "vitest";
import {
  addressSchema,
  afterSalesRequestSchema,
  buildOrderInvoiceNumber,
  buildOrderShareSubject,
  buildPlainOrderShareText,
  canCustomerCancelOrder,
  canCustomerRequestAfterSales,
  customProgress,
  designRequestContactSchema,
  inTab,
  isDamageClaimReason,
  isShippedStatus,
  matchesSavedDesign,
  orderAcceptanceState,
  orderTrackingUrl,
  phoneSchema,
  stepIndex,
  tabOf,
  webhookUrlSchema,
} from "@/lib/account";

describe("order tabs", () => {
  it("production through out-for-delivery is live", () => {
    expect(tabOf("in_production")).toBe("live");
    expect(tabOf("out_for_delivery")).toBe("live");
  });
  it("delivered is not live", () => expect(inTab("delivered", "live")).toBe(false));
  it("cancelled, replaced and returns get their own tabs", () => {
    expect(tabOf("cancelled")).toBe("cancelled");
    expect(tabOf("replaced")).toBe("replaced");
    expect(tabOf("returned")).toBe("returns");
  });
  it("timeline order is production → QC → dispatched → out for delivery → delivered", () => {
    expect(stepIndex("quality_check")).toBe(1);
    expect(stepIndex("delivered")).toBe(4);
  });
});

describe("customer details", () => {
  const request = { name: "Asha", email: "asha@example.com", phone: "9876543210", pin: "400001" };
  it("requires a name on design requests", () => {
    expect(designRequestContactSchema.safeParse(request).success).toBe(true);
    expect(designRequestContactSchema.safeParse({ ...request, name: " " }).success).toBe(false);
  });
  it("requires a valid email on design requests", () => {
    expect(designRequestContactSchema.safeParse({ ...request, email: "" }).success).toBe(false);
    expect(designRequestContactSchema.safeParse({ ...request, email: "invalid" }).success).toBe(false);
  });
  it("requires a phone number on design requests", () => {
    expect(designRequestContactSchema.safeParse({ ...request, phone: "" }).success).toBe(false);
  });
  it("accepts a 10-digit Indian mobile", () => expect(phoneSchema.safeParse("9876543210").success).toBe(true));
  it("rejects short mobiles", () => expect(phoneSchema.safeParse("98765").success).toBe(false));
  it("requires a 6-digit PIN", () => {
    const base = { label: "Home", name: "A", phone: "9876543210", line1: "12 Road", line2: "", city: "Mumbai", state: "MH" };
    expect(addressSchema.safeParse({ ...base, pin: "400001" }).success).toBe(true);
    expect(addressSchema.safeParse({ ...base, pin: "4000" }).success).toBe(false);
  });
});

describe("advance-paid custom progress", () => {
  it("does not expose progress before the advance is paid, even for a quote", () => {
    expect(customProgress({ deposit_status: "pending", status: "requested" })).toBeNull();
    expect(customProgress({ deposit_status: "pending", status: "quoted" })).toBeNull();
  });
  it("starts at received once payment is confirmed", () => {
    expect(customProgress({ deposit_status: "paid", status: "requested" })).toBe("received");
  });
  it("reflects the team's review, quote, acceptance and decline", () => {
    for (const status of ["reviewing", "quoted", "accepted", "declined"] as const) {
      expect(customProgress({ deposit_status: "paid", status })).toBe(status);
    }
  });
  it("links requests to the saved design even after editing it", () => {
    expect(matchesSavedDesign({ id: "lamp-1", design: { height: 30 } }, { contact: { saved_design_id: "lamp-1" }, design: { height: 20 } })).toBe(true);
    expect(matchesSavedDesign({ id: "lamp-2", design: { height: 20 } }, { contact: { saved_design_id: "lamp-1" }, design: { height: 20 } })).toBe(false);
  });
  it("matches older snapshots regardless of object key ordering", () => {
    expect(matchesSavedDesign({ id: "old", design: { shape: "lamp", height: 20 } }, { contact: {}, design: { height: 20, shape: "lamp" } })).toBe(true);
    expect(matchesSavedDesign({ id: "old", design: { height: 30 } }, { contact: {}, design: { height: 20 } })).toBe(false);
  });
});

describe("acceptance, cancellation, return/replace, and webhook rules", () => {
  it("reports pending, accepted, and cancelled acceptance states accurately", () => {
    expect(orderAcceptanceState({ status: "in_production", confirmed_at: null })).toBe("pending");
    expect(
      orderAcceptanceState({ status: "in_production", confirmed_at: "2026-12-23T10:00:00.000Z" }),
    ).toBe("accepted");
    expect(orderAcceptanceState({ status: "cancelled", confirmed_at: null })).toBe("cancelled");
  });

  it("allows customer cancellation only before dispatch", () => {
    expect(canCustomerCancelOrder({ status: "in_production" })).toBe(true);
    expect(canCustomerCancelOrder({ status: "quality_check" })).toBe(true);
    expect(canCustomerCancelOrder({ status: "dispatched" })).toBe(false);
    expect(canCustomerCancelOrder({ status: "delivered" })).toBe(false);
    expect(canCustomerCancelOrder({ status: "cancelled" })).toBe(false);
  });

  it("allows return or replacement request only once delivered with no pending/accepted request", () => {
    expect(canCustomerRequestAfterSales({ status: "in_production" })).toBe(false);
    expect(canCustomerRequestAfterSales({ status: "delivered", after_sales_request: null })).toBe(true);
    expect(
      canCustomerRequestAfterSales({
        status: "delivered",
        after_sales_request: {
          id: "r1",
          kind: "return",
          status: "declined",
          reason: "Damaged",
          comment: "Box was damaged upon arrival",
          item_names: ["Stack Lamp"],
          media: [],
          requested_at: "2026-12-23T10:00:00.000Z",
          decided_at: "2026-12-23T12:00:00.000Z",
          decided_by: "admin",
          admin_note: "Need full video",
        },
      }),
    ).toBe(true);
    expect(
      canCustomerRequestAfterSales({
        status: "delivered",
        after_sales_request: {
          id: "r1",
          kind: "return",
          status: "pending",
          reason: "Damaged",
          comment: "Box was damaged upon arrival",
          item_names: ["Stack Lamp"],
          media: [],
          requested_at: "2026-12-23T10:00:00.000Z",
          decided_at: null,
          decided_by: null,
          admin_note: null,
        },
      }),
    ).toBe(false);
  });

  it("validates return/replacement requests require comment, item, and unboxing media", () => {
    const valid = {
      orderId: "ord-1",
      kind: "replace",
      reason: "Damaged during transit",
      comment: "Lamp shade had a crack visible in the unboxing video.",
      item_names: ["Stack Lamp"],
      media: [
        {
          id: "m1",
          file_name: "ord-1-abcdef123456.mp4",
          url: "/api/after-sales/media/ord-1-abcdef123456.mp4",
          name: "unboxing.mp4",
          kind: "video",
          mime_type: "video/mp4",
          size_bytes: 1200000,
        },
      ],
    };
    expect(afterSalesRequestSchema.safeParse(valid).success).toBe(true);
    expect(afterSalesRequestSchema.safeParse({ ...valid, media: [] }).success).toBe(false);
    expect(afterSalesRequestSchema.safeParse({ ...valid, comment: "broken" }).success).toBe(false);
  });

  it("accepts empty or clean https webhook URLs and rejects http or credentialed URLs", () => {
    expect(webhookUrlSchema.safeParse("").success).toBe(true);
    expect(webhookUrlSchema.safeParse("https://script.google.com/macros/s/abc/exec").success).toBe(true);
    expect(webhookUrlSchema.safeParse("http://example.com/hook").success).toBe(false);
    expect(webhookUrlSchema.safeParse("https://user:pass@example.com/hook").success).toBe(false);
  });

  it("formats invoice numbers deterministically from order numbers", () => {
    expect(buildOrderInvoiceNumber("LL-A1B2C3")).toBe("INV-LL-A1B2C3");
    expect(buildOrderInvoiceNumber("INV-LL-99")).toBe("INV-LL-99");
  });

  it("enforces at least one unboxing video for damage, defect, or missing-parts claims", () => {
    expect(isDamageClaimReason("Damaged during transit")).toBe(true);
    expect(isDamageClaimReason("Print defect or surface flaw")).toBe(true);
    expect(isDamageClaimReason("Missing parts or accessories")).toBe(true);
    expect(isDamageClaimReason("Wrong item, colour, or size received")).toBe(false);

    const photo = {
      id: "p1",
      file_name: "ord-1-photo123456.jpg",
      url: "/api/after-sales/media/ord-1-photo123456.jpg",
      name: "damage.jpg",
      kind: "image" as const,
      mime_type: "image/jpeg",
      size_bytes: 250000,
    };
    const video = {
      id: "v1",
      file_name: "ord-1-video123456.mp4",
      url: "/api/after-sales/media/ord-1-video123456.mp4",
      name: "unboxing.mp4",
      kind: "video" as const,
      mime_type: "video/mp4",
      size_bytes: 1500000,
    };

    const base = {
      orderId: "ord-1",
      kind: "replace" as const,
      comment: "The shade arrived cracked inside the parcel.",
      item_names: ["Stack Lamp"],
    };

    expect(
      afterSalesRequestSchema.safeParse({ ...base, reason: "Damaged during transit", media: [photo] })
        .success,
    ).toBe(false);
    expect(
      afterSalesRequestSchema.safeParse({
        ...base,
        reason: "Damaged during transit",
        media: [photo, video],
      }).success,
    ).toBe(true);
    expect(
      afterSalesRequestSchema.safeParse({
        ...base,
        reason: "Wrong item, colour, or size received",
        media: [photo],
      }).success,
    ).toBe(true);
  });

  it("identifies shipped statuses and blocks cancellation once shipped", () => {
    expect(isShippedStatus("in_production")).toBe(false);
    expect(isShippedStatus("quality_check")).toBe(false);
    expect(isShippedStatus("dispatched")).toBe(true);
    expect(isShippedStatus("out_for_delivery")).toBe(true);
    expect(isShippedStatus("delivered")).toBe(true);
    expect(canCustomerCancelOrder({ status: "out_for_delivery" })).toBe(false);
  });

  it("builds milestone-aware dispatch tracking messages and tracking URLs", () => {
    expect(orderTrackingUrl("  ")).toBeNull();
    expect(orderTrackingUrl("14298123")).toBe("https://shiprocket.co/tracking/14298123");

    const dispatched = {
      number: "LL-TRACK1",
      customer_name: "Asha",
      status: "dispatched",
      confirmed_at: "2026-12-20T10:00:00.000Z",
      courier: "Delhivery",
      awb: "14298123",
    };
    expect(buildOrderShareSubject(dispatched)).toContain("dispatched");
    expect(buildOrderShareSubject(dispatched)).toContain("14298123");

    const body = buildPlainOrderShareText(dispatched);
    expect(body).toContain("Hi Asha,");
    expect(body).toContain("Delhivery");
    expect(body).toContain("AWB: 14298123");
    expect(body).toContain("https://shiprocket.co/tracking/14298123");
  });
});

