import { createFileRoute, notFound } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { ExternalLink, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { defaults, mergeContent, sections, type ContentKey } from "@/lib/cms-schema";
import { FieldInput, TypographyControls, labelCls } from "@/components/admin/fields";
import type { TextStyleMap } from "@/lib/cms-typography";
import type { Json } from "@/integrations/supabase/types";

export const Route = createFileRoute("/_authenticated/admin/content/$key")({
  head: () => ({
    meta: [
      { title: "Page Content Editor — Layer & Loop CMS" },
      { name: "description", content: "Edit Layer & Loop page content and images." },
      { property: "og:title", content: "Page Content Editor — Layer & Loop CMS" },
      { property: "og:description", content: "Edit Layer & Loop page content and images." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),

  beforeLoad: ({ params }) => {
    if (!(params.key in sections)) throw notFound();
  },
  component: ContentEditor,
});

const PREVIEW_PATH: Partial<Record<ContentKey, string>> = {
  home: "/",
  space: "/space",
  culture: "/culture",
  catalogSpace: "/products?world=space",
  catalogCulture: "/products?world=culture",
  catalog: "/products",
  about: "/about",
  trade: "/trade",
  custom: "/custom",
  contact: "/contactus",
  terms: "/terms",
  returns: "/returns",
};

const NON_TYPOGRAPHY_KEYS = new Set([
  "email",
  "tradeEmail",
  "phone",
  "whatsapp",
  "showWhatsappButton",
  "gramPrice",
  "basePrice",
  "lightKitPrice",
  "waterproofLoops",
]);

function ContentEditor() {
  const { key: rawKey } = Route.useParams();
  const key = rawKey as ContentKey;
  const spec = sections[key];
  const qc = useQueryClient();
  const saved = useQuery({
    queryKey: ["admin", "content", key],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("site_content")
        .select("data")
        .eq("key", key)
        .maybeSingle();
      if (error) throw error;
      return data?.data ?? null;
    },
  });
  const products = useQuery({
    queryKey: ["admin", "product-options"],
    queryFn: async () =>
      (await supabase.from("products").select("slug, name").order("sort")).data ?? [],
  });
  const [value, setValue] = useState<Record<string, unknown> | null>(null);
  const [loadedKey, setLoadedKey] = useState<ContentKey | null>(null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setValue(null);
    setLoadedKey(null);
    setDirty(false);
  }, [key]);

  useEffect(() => {
    if (saved.isSuccess) {
      setValue(mergeContent(key, saved.data) as Record<string, unknown>);
      setLoadedKey(key);
      setDirty(false);
    }
  }, [saved.isSuccess, saved.data, key]);

  const save = async () => {
    if (!value) return;
    setBusy(true);
    const payload = Object.fromEntries(
      Object.entries(value).filter(([k]) => !k.startsWith("__")),
    );
    const { error } = await supabase
      .from("site_content")
      .upsert({ key, data: payload as NonNullable<Json> });
    setBusy(false);
    if (error) {
      toast.error(`Couldn't save: ${error.message}`);
      return;
    }
    setDirty(false);
    toast.success("Saved — the website is updated");
    qc.invalidateQueries({ queryKey: ["site"] });
    qc.invalidateQueries({ queryKey: ["admin", "content", key] });
  };

  const reset = () => {
    setValue({ ...(defaults[key] as Record<string, unknown>) });
    setDirty(true);
  };

  if (!value || loadedKey !== key) return <Loader2 className="h-6 w-6 animate-spin" />;

  const previewHref = PREVIEW_PATH[key];
  const rawStyles = value["styles"];
  const styles = (rawStyles && typeof rawStyles === "object" ? rawStyles : {}) as TextStyleMap;

  const setFieldStyle = (fieldKey: string, nextStyle: TextStyleMap[string] | undefined) => {
    setValue((cur) => {
      if (!cur) return cur;
      const existing = cur["styles"];
      const curStyles = {
        ...((existing && typeof existing === "object" ? existing : {}) as TextStyleMap),
      };
      if (nextStyle) curStyles[fieldKey] = nextStyle;
      else delete curStyles[fieldKey];
      return { ...cur, styles: curStyles };
    });
    setDirty(true);
  };

  return (
    <div className="max-w-3xl pb-24">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold">{spec.title}</h1>
          <p className="mt-2 text-muted-foreground">{spec.description}</p>
        </div>
        {previewHref && (
          <a
            href={previewHref}
            target="_blank"
            rel="noreferrer"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-border px-4 py-2 text-xs font-semibold hover:border-foreground"
          >
            View live page <ExternalLink className="h-3.5 w-3.5" />
          </a>
        )}
      </div>
      <div className="mt-8 space-y-6">
        {spec.groups.map((g) => (
          <section key={g.title} className="rounded-2xl border border-border bg-card p-6">
            <h2 className="font-display text-lg font-semibold">{g.title}</h2>
            <div className="mt-5 grid gap-5">
              {g.fields.map((f) => {
                const canStyle =
                  (f.t === "text" || f.t === "textarea") && !NON_TYPOGRAPHY_KEYS.has(f.k);
                return (
                  <div key={f.k} className="grid gap-1.5">
                    <span className={labelCls}>{f.label}</span>
                    <FieldInput
                      field={f}
                      value={value[f.k]}
                      products={products.data ?? []}
                      onChange={(v) => {
                        setValue((cur) => ({ ...cur, [f.k]: v }));
                        setDirty(true);
                      }}
                    />
                    {f.help && <span className="text-xs text-muted-foreground">{f.help}</span>}
                    {canStyle && (
                      <TypographyControls
                        value={styles[f.k]}
                        onChange={(next) => setFieldStyle(f.k, next)}
                      />
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        ))}
      </div>
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-background/95 py-3 pl-[17rem] pr-8 backdrop-blur">
        <div className="flex max-w-3xl items-center justify-between gap-4">
          <button
            type="button"
            onClick={reset}
            className="text-xs text-muted-foreground hover:text-foreground"
          >
            Restore original text &amp; photos
          </button>
          <div className="flex items-center gap-3">
            {dirty && <span className="text-xs text-muted-foreground">Unsaved changes</span>}
            <button
              onClick={save}
              disabled={busy || !dirty}
              className="rounded-full bg-primary px-6 py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-50"
            >
              {busy ? "Saving…" : "Save changes"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
