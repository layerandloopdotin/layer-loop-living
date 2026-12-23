import { useSyncExternalStore } from "react";
import { sameEngraving, type Engraving } from "@/lib/engraving";

export type CartLine = {
  slug: string;
  qty: number;
  colour?: string;
  variant?: string;
  engraving?: Engraving;
};
const same = (
  c: CartLine,
  slug: string,
  variant?: string,
  engraving?: Engraving,
  colour?: string,
) =>
  c.slug === slug &&
  (c.colour ?? "") === (colour ?? "") &&
  (c.variant ?? "") === (variant ?? "") &&
  sameEngraving(c.engraving, engraving);
type State = { cart: CartLine[]; wishlist: string[] };

const KEY = "ll-shop-v1";
const empty: State = { cart: [], wishlist: [] };
let state: State = empty;
let loaded = false;
const listeners = new Set<() => void>();

function sanitize(raw: unknown): State {
  if (!raw || typeof raw !== "object") return empty;
  const obj = raw as Record<string, unknown>;
  const rawCart = obj["cart"];
  const rawWishlist = obj["wishlist"];
  const cart: CartLine[] = [];
  if (Array.isArray(rawCart)) {
    for (const item of rawCart) {
      if (!item || typeof item !== "object") continue;
      const line = item as Record<string, unknown>;
      const rawSlug = line["slug"];
      const slug = typeof rawSlug === "string" ? rawSlug.trim() : "";
      const rawQty = line["qty"];
      const qtyNum = typeof rawQty === "number" ? rawQty : Number(rawQty);
      if (!slug || !Number.isFinite(qtyNum) || qtyNum <= 0) continue;
      const qty = Math.min(10, Math.max(1, Math.round(qtyNum)));
      const rawColour = line["colour"];
      const colour = typeof rawColour === "string" && rawColour.trim() ? rawColour.trim() : undefined;
      const rawVariant = line["variant"];
      const variant = typeof rawVariant === "string" && rawVariant ? rawVariant : undefined;
      const rawEngraving = line["engraving"];
      const engraving =
        rawEngraving && typeof rawEngraving === "object"
          ? (rawEngraving as Engraving)
          : undefined;
      const idx = cart.findIndex((c) => same(c, slug, variant, engraving, colour));
      if (idx >= 0) {
        cart[idx] = { ...cart[idx]!, qty: Math.min(10, cart[idx]!.qty + qty) };
      } else {
        cart.push({
          slug,
          qty,
          ...(colour ? { colour } : {}),
          ...(variant ? { variant } : {}),
          ...(engraving ? { engraving } : {}),
        });
      }
    }
  }
  const wishlist = Array.isArray(rawWishlist)
    ? Array.from(
        new Set(
          rawWishlist
            .filter((s): s is string => typeof s === "string")
            .map((s) => s.trim())
            .filter(Boolean),
        ),
      )
    : [];
  return { cart, wishlist };
}

function load() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  try {
    const raw = window.localStorage.getItem(KEY);
    if (raw) {
      state = sanitize(JSON.parse(raw));
    }
  } catch {
    state = empty;
  }
}

function set(next: State) {
  state = sanitize(next);
  try {
    window.localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* ignore */
  }
  listeners.forEach((l) => l());
}

if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key !== KEY) return;
    loaded = false;
    load();
    listeners.forEach((l) => l());
  });
}

export function useShop() {
  return useSyncExternalStore(
    (l) => {
      load();
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => (load(), state),
    () => empty,
  );
}

/** Filters raw persisted slugs against the live product catalog so stale/deleted slugs never inflate counts. */
export function filterShopByCatalog(
  shopState: State,
  hasProduct: (slug: string) => boolean,
): { cart: CartLine[]; wishlist: string[]; cartCount: number; wishlistCount: number } {
  const cart = shopState.cart.filter((c) => hasProduct(c.slug));
  const wishlist = shopState.wishlist.filter((slug) => hasProduct(slug));
  return {
    cart,
    wishlist,
    cartCount: cart.reduce((sum, c) => sum + c.qty, 0),
    wishlistCount: wishlist.length,
  };
}

export const shop = {
  add(slug: string, qty = 1, variant?: string, engraving?: Engraving, colour?: string) {
    load();
    const cleanSlug = slug.trim();
    if (!cleanSlug) return;
    const cleanColour = colour?.trim() || undefined;
    const found = state.cart.find((c) => same(c, cleanSlug, variant, engraving, cleanColour));
    set({
      ...state,
      cart: found
        ? state.cart.map((c) =>
            same(c, cleanSlug, variant, engraving, cleanColour)
              ? { ...c, qty: Math.min(10, c.qty + qty) }
              : c,
          )
        : [
            ...state.cart,
            {
              slug: cleanSlug,
              qty: Math.min(10, Math.max(1, Math.round(qty))),
              ...(cleanColour ? { colour: cleanColour } : {}),
              ...(variant ? { variant } : {}),
              ...(engraving ? { engraving } : {}),
            },
          ],
    });
  },
  setQty(slug: string, qty: number, variant?: string, engraving?: Engraving, colour?: string) {
    load();
    const cleanColour = colour?.trim() || undefined;
    set({
      ...state,
      cart:
        qty <= 0
          ? state.cart.filter((c) => !same(c, slug, variant, engraving, cleanColour))
          : state.cart.map((c) =>
              same(c, slug, variant, engraving, cleanColour)
                ? { ...c, qty: Math.min(10, qty) }
                : c,
            ),
    });
  },
  toggleWish(slug: string) {
    load();
    const cleanSlug = slug.trim();
    if (!cleanSlug) return;
    set({
      ...state,
      wishlist: state.wishlist.includes(cleanSlug)
        ? state.wishlist.filter((s) => s !== cleanSlug)
        : [...state.wishlist, cleanSlug],
    });
  },
  prune(hasProduct: (slug: string) => boolean) {
    load();
    const nextCart = state.cart.filter((c) => hasProduct(c.slug));
    const nextWishlist = state.wishlist.filter((s) => hasProduct(s));
    if (nextCart.length !== state.cart.length || nextWishlist.length !== state.wishlist.length) {
      set({ cart: nextCart, wishlist: nextWishlist });
    }
  },
  clearCart() {
    load();
    if (state.cart.length > 0) {
      set({ ...state, cart: [] });
    }
  },
};
