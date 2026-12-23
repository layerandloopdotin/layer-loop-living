export type CityTier = "metro" | "tier2_3";

export type DeliveryResult =
  | { ok: false; message: string }
  | {
      ok: true;
      days: string;
      dateRange: string;
      message: string;
      city?: string;
      state?: string;
      tier?: CityTier;
      tierLabel?: string;
    };

export const METRO_DELIVERY_DAYS = "7–10 days";
export const TIER2_3_DELIVERY_DAYS = "10–14 days";

/** Validates a 6-digit Indian PIN code (first digit 1-9). Returns normalized PIN or null. */
export function normalizeIndianPincode(input: string): string | null {
  const pin = input.trim();
  return /^[1-9]\d{5}$/.test(pin) ? pin : null;
}

export function deliveryWindowForTier(tier: CityTier): {
  days: string;
  tierLabel: string;
  minDays: number;
  maxDays: number;
} {
  if (tier === "metro") {
    return { days: METRO_DELIVERY_DAYS, tierLabel: "Metro", minDays: 7, maxDays: 10 };
  }
  return { days: TIER2_3_DELIVERY_DAYS, tierLabel: "Tier 2–3", minDays: 10, maxDays: 14 };
}

export function formatDeliveryDateWindow(
  minDays: number,
  maxDays: number,
  now = new Date(),
): string {
  const fmt = new Intl.DateTimeFormat("en-IN", { month: "short", day: "numeric" });
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() + minDays);
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + maxDays);
  return `${fmt.format(start)} – ${fmt.format(end)}`;
}

export function formatTierDeliveryResult(
  pin: string,
  tier: CityTier,
  city?: string,
  state?: string,
  now = new Date(),
): Extract<DeliveryResult, { ok: true }> {
  const { days, tierLabel, minDays, maxDays } = deliveryWindowForTier(tier);
  const dateRange = formatDeliveryDateWindow(minDays, maxDays, now);
  const place = [city?.trim(), state?.trim()].filter(Boolean).join(", ");
  const message = place
    ? `Estimated delivery to ${place} (${pin}) by ${dateRange} (${days}).`
    : `Estimated delivery to ${pin} by ${dateRange} (${days}).`;
  return {
    ok: true,
    days,
    dateRange,
    tier,
    tierLabel,
    message,
    ...(city?.trim() ? { city: city.trim() } : {}),
    ...(state?.trim() ? { state: state.trim() } : {}),
  };
}

/** Synchronous standard PIN check (fallback before AI city-tier classification completes). */
export function checkPincode(input: string, now = new Date()): DeliveryResult {
  const pin = normalizeIndianPincode(input);
  if (!pin) return { ok: false, message: "Enter a valid 6-digit PIN code." };
  const dateRange = formatDeliveryDateWindow(7, 10, now);
  return {
    ok: true,
    days: METRO_DELIVERY_DAYS,
    dateRange,
    message: `Estimated delivery to ${pin} by ${dateRange} (${METRO_DELIVERY_DAYS}).`,
  };
}
