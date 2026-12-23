import type { CSSProperties } from "react";

export type TextStyle = {
  font?: string | undefined;
  size?: number | undefined;
  color?: string | undefined;
};

export type TextStyleMap = Record<string, TextStyle>;

export const FONT_OPTIONS = [
  { value: "", label: "Default (theme)", css: "" },
  { value: "Outfit", label: "Outfit (Display Sans)", css: '"Outfit", sans-serif' },
  { value: "DM Sans", label: "DM Sans (Clean Body)", css: '"DM Sans", sans-serif' },
  {
    value: "Plus Jakarta Sans",
    label: "Plus Jakarta Sans (Editorial)",
    css: '"Plus Jakarta Sans", sans-serif',
  },
  { value: "Manrope", label: "Manrope (Geometric)", css: '"Manrope", sans-serif' },
  {
    value: "Bricolage Grotesque",
    label: "Bricolage Grotesque (Expressive)",
    css: '"Bricolage Grotesque", sans-serif',
  },
  { value: "Oswald", label: "Oswald (Condensed)", css: '"Oswald", sans-serif' },
  {
    value: "Barlow Condensed",
    label: "Barlow Condensed (Tall)",
    css: '"Barlow Condensed", sans-serif',
  },
  {
    value: "Playfair Display",
    label: "Playfair Display (High-Contrast Serif)",
    css: '"Playfair Display", serif',
  },
  {
    value: "Cormorant Garamond",
    label: "Cormorant Garamond (Luxury Serif)",
    css: '"Cormorant Garamond", serif',
  },
  { value: "Roboto Slab", label: "Roboto Slab (Architectural Serif)", css: '"Roboto Slab", serif' },
  { value: "Cinzel", label: "Cinzel (Classical)", css: '"Cinzel", serif' },
  { value: "Space Mono", label: "Space Mono (Technical)", css: '"Space Mono", monospace' },
  { value: "Caveat", label: "Caveat (Handwritten)", css: '"Caveat", cursive' },
  { value: "Great Vibes", label: "Great Vibes (Script)", css: '"Great Vibes", cursive' },
] as const;

/** Numeric font sizes from 8px to 200px in exact steps of 4px. */
export const FONT_SIZE_OPTIONS: number[] = Array.from({ length: 49 }, (_, i) => 8 + i * 4);

const FONT_CSS_BY_NAME: Record<string, string> = Object.fromEntries(
  FONT_OPTIONS.filter((f) => f.value).map((f) => [f.value, f.css]),
);

export function resolveFontFamilyCss(font?: string): string | undefined {
  if (!font) return undefined;
  return FONT_CSS_BY_NAME[font] ?? font;
}

export function normalizeTextStyle(raw: unknown): TextStyle | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Record<string, unknown>;
  const fontVal = r["font"];
  const font = typeof fontVal === "string" && fontVal.trim() ? fontVal.trim() : undefined;
  const sizeVal = r["size"];
  const rawSize = typeof sizeVal === "number" ? sizeVal : Number(sizeVal);
  const size =
    Number.isFinite(rawSize) && rawSize >= 8 && rawSize <= 200
      ? Math.round(rawSize / 4) * 4
      : undefined;
  const colorVal = r["color"];
  const color = typeof colorVal === "string" && colorVal.trim() ? colorVal.trim() : undefined;
  if (!font && !size && !color) return undefined;
  return { ...(font ? { font } : {}), ...(size ? { size } : {}), ...(color ? { color } : {}) };
}

export function textStyleCss(
  styles: Record<string, unknown> | undefined,
  key: string,
): CSSProperties | undefined {
  if (!styles || typeof styles !== "object") return undefined;
  const s = normalizeTextStyle(styles[key]);
  if (!s) return undefined;
  const out: CSSProperties = {};
  const ff = resolveFontFamilyCss(s.font);
  if (ff) out.fontFamily = ff;
  if (s.size) {
    // At >=1100px viewports this hits the exact pixel size; on smaller phones it scales gracefully so 120px+ titles don't clip.
    if (s.size <= 28) {
      out.fontSize = `${s.size}px`;
    } else {
      const minPx = Math.max(20, Math.round(s.size * 0.52));
      const vw = +(s.size / 11).toFixed(2);
      out.fontSize = `clamp(${minPx}px, ${vw}vw, ${s.size}px)`;
    }
  }
  if (s.color) out.color = s.color;
  return Object.keys(out).length ? out : undefined;
}

export function styledTextProps(
  content: unknown,
  key: string,
): { style?: CSSProperties | undefined } {
  if (!content || typeof content !== "object") return {};
  const styles = (content as { styles?: Record<string, unknown> }).styles;
  const style = textStyleCss(styles, key);
  return style ? { style } : {};
}
