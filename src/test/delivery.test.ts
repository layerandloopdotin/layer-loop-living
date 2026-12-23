import { describe, expect, it } from "vitest";
import {
  checkPincode,
  deliveryWindowForTier,
  formatTierDeliveryResult,
  METRO_DELIVERY_DAYS,
  TIER2_3_DELIVERY_DAYS,
} from "@/lib/delivery";

describe("checkPincode & tier delivery", () => {
  const fixedNow = new Date(2026, 11, 17); // Dec 17, 2026

  it("rejects PINs that are not 6 digits", () => expect(checkPincode("4000").ok).toBe(false));
  it("rejects PINs starting with 0", () => expect(checkPincode("012345").ok).toBe(false));

  it("uses 7–10 days as standard delivery estimate with tentative arrival dates", () => {
    const r = checkPincode("560001", fixedNow);
    expect(r.ok && r.days).toBe("7–10 days");
    expect(r.ok && r.dateRange).toBe("24 Dec – 27 Dec");
  });

  it("maps Metro cities to 7–10 days and Tier 2–3 cities to 10–14 days without exposing tier labels", () => {
    expect(deliveryWindowForTier("metro").days).toBe(METRO_DELIVERY_DAYS);
    expect(deliveryWindowForTier("tier2_3").days).toBe(TIER2_3_DELIVERY_DAYS);

    const metroRes = formatTierDeliveryResult("400050", "metro", "Mumbai", "Maharashtra", fixedNow);
    expect(metroRes.days).toBe("7–10 days");
    expect(metroRes.message).toContain("Mumbai, Maharashtra (400050)");
    expect(metroRes.message).toContain(metroRes.dateRange);
    expect(metroRes.message).not.toMatch(/Metro|Tier 2/i);

    const tier2Res = formatTierDeliveryResult("302001", "tier2_3", "Jaipur", "Rajasthan", fixedNow);
    expect(tier2Res.days).toBe("10–14 days");
    expect(tier2Res.message).toContain("Jaipur, Rajasthan (302001)");
    expect(tier2Res.message).toContain(tier2Res.dateRange);
    expect(tier2Res.message).not.toMatch(/Metro|Tier 2/i);
  });
});
