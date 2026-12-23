import { describe, expect, it } from "vitest";
import { defaults, mergeContent } from "@/lib/cms-schema";
import {
  FONT_SIZE_OPTIONS,
  normalizeTextStyle,
  textStyleCss,
} from "@/lib/cms-typography";
import { filterShopByCatalog } from "@/lib/shop";

describe("cms-typography", () => {
  it("provides numeric font sizes from 8 to 200 in steps of 4", () => {
    expect(FONT_SIZE_OPTIONS[0]).toBe(8);
    expect(FONT_SIZE_OPTIONS[FONT_SIZE_OPTIONS.length - 1]).toBe(200);
    for (let i = 1; i < FONT_SIZE_OPTIONS.length; i++) {
      expect(FONT_SIZE_OPTIONS[i]! - FONT_SIZE_OPTIONS[i - 1]!).toBe(4);
    }
  });

  it("resolves font family, responsive numeric size, and color cleanly", () => {
    const css = textStyleCss(
      { heroTitle: { font: "Playfair Display", size: 64, color: "#ff9900" } },
      "heroTitle",
    );
    expect(css?.fontFamily).toContain("Playfair Display");
    expect(css?.fontSize).toContain("64px");
    expect(css?.color).toBe("#ff9900");
  });

  it("snaps out-of-step sizes to nearest multiple of 4 and rejects invalid sizes", () => {
    expect(normalizeTextStyle({ size: 22 })).toEqual({ size: 24 });
    expect(normalizeTextStyle({ size: 4 })).toBeUndefined();
    expect(normalizeTextStyle({ size: 240 })).toBeUndefined();
  });
});

describe("cms-schema updates", () => {
  it("defaults Space and Culture category headings to Shop by Category, Best Sellers CTAs, Custom heading, and Culture philosophy", () => {
    expect(defaults.space.categoriesTitle).toBe("Shop by Category");
    expect(defaults.culture.categoriesTitle).toBe("Shop by Category");
    expect(defaults.space.editButton).toBe("Best Sellers");
    expect(defaults.culture.dropsButton).toBe("Best Sellers");
    expect(defaults.culture.philosophyTitle).toBeTruthy();
    expect(defaults.culture.philosophyText).toBeTruthy();
    expect(defaults.home.customEyebrow).toBe("Custom");
    expect(defaults.home.customButton).toBeTruthy();
    expect(defaults.home.customReel.length).toBeGreaterThan(1);
    expect(defaults.custom.sandboxDisclaimer).toBeTruthy();
    expect(defaults.custom.briefDisclaimer).toBeTruthy();
  });

  it("preserves styles map through mergeContent cleanly", () => {
    const merged = mergeContent("home", {
      marquee: "Slow   spaced   text",
      styles: { marquee: { font: "Space Mono", size: 24, color: "#f37324" } },
    });
    expect(merged.marquee).toBe("Slow   spaced   text");
    expect(merged.styles["marquee"]).toEqual({
      font: "Space Mono",
      size: 24,
      color: "#f37324",
    });
  });
});

describe("filterShopByCatalog", () => {
  it("filters out stale or unknown slugs so cart and wishlist never show phantom counts", () => {
    const known = new Set(["stack-lamp"]);
    const res = filterShopByCatalog(
      {
        cart: [
          { slug: "deleted-legacy-item", qty: 1 },
          { slug: "stack-lamp", qty: 1 },
        ],
        wishlist: ["ghost-slug", "stack-lamp"],
      },
      (s) => known.has(s),
    );
    expect(res.cartCount).toBe(1);
    expect(res.wishlistCount).toBe(1);

    const emptyRes = filterShopByCatalog(
      {
        cart: [{ slug: "deleted-legacy-item", qty: 1 }],
        wishlist: ["ghost-slug"],
      },
      (s) => known.has(s),
    );
    expect(emptyRes.cartCount).toBe(0);
    expect(emptyRes.wishlistCount).toBe(0);
  });

  it("clears the cart cleanly via shop.clearCart without removing saved wishlist items", async () => {
    const { shop } = await import("@/lib/shop");
    shop.clearCart();
    shop.add("stack-lamp", 2);
    shop.toggleWish("stack-lamp");
    shop.clearCart();
    const raw = JSON.parse(window.localStorage.getItem("ll-shop-v1") ?? "{}") as {
      cart?: unknown[];
      wishlist?: string[];
    };
    expect(raw.cart).toEqual([]);
    expect(raw.wishlist).toContain("stack-lamp");
  });
});

