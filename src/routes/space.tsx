import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { useEffect, useState } from "react";
import { MarqueeStrip } from "@/components/marquee-strip";
import { Page, ProductCard } from "@/components/site";
import { InstagramStrip } from "@/components/instagram-strip";
import { CenterRail } from "@/components/center-rail";
import { featuredProducts, inWorld, worldCategories } from "@/lib/catalog";
import { styledTextProps } from "@/lib/cms-typography";
import { setWorld } from "@/lib/world";
import { img } from "@/lib/media";
import { useSite } from "@/lib/site";
import { useWorldTransition } from "@/components/motion";

export const Route = createFileRoute("/space")({
  head: () => ({
    meta: [
      { title: "Space — Lighting & Living Objects | Layer & Loop" },
      {
        name: "description",
        content:
          "Sculptural, atmospheric lighting and objects crafted for interiors that feel timeless.",
      },
      { property: "og:title", content: "Space by Layer & Loop" },
      {
        property: "og:description",
        content: "Sculptural lighting and objects for everyday living.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: SpacePage,
});

function SpacePage() {
  const { arrivingWorld, clearArrival } = useWorldTransition();
  const [enteredFromBridge] = useState(() => arrivingWorld === "space");
  const fromBridge = arrivingWorld === "space";
  useEffect(() => {
    setWorld("space");
    if (fromBridge) {
      const id = window.setTimeout(() => clearArrival("space"), 950);
      return () => window.clearTimeout(id);
    }
  }, [fromBridge, clearArrival]);
  const site = useSite();
  const s = site.content("space");
  const c = site.content("home");
  const edit = featuredProducts(inWorld(site.products, "space")).slice(0, 3);
  const cats = worldCategories(site.categories, site.products, "space").filter((x) => x.image);
  const livingTitle = s.livingTitle || c.livingTitle;
  const livingImage = s.livingImage || c.livingImage;

  return (
    <Page>
      <section
        data-world-hero=""
        className="relative h-[70svh] min-h-[460px] max-h-[760px] w-full overflow-hidden bg-ink text-ink-foreground"
      >
        <img
          src={img(s.image)}
          alt={s.title}
          className={`absolute inset-0 h-full w-full object-cover ${enteredFromBridge ? "" : "hero-settle-space"}`}
        />
        <div className="absolute inset-0 bg-gradient-to-t from-ink/90 via-ink/45 to-ink/25" />
        <div className="relative mx-auto flex h-full max-w-7xl flex-col justify-end px-6 pb-12 pt-16 md:px-12 md:pb-16">
          {s.eyebrow && (
            <p
              {...styledTextProps(s, "eyebrow")}
              className="hero-text-rise text-xs font-bold uppercase tracking-[0.25em] text-primary"
              style={{ ...styledTextProps(s, "eyebrow").style, animationDelay: fromBridge ? "260ms" : "80ms" }}
            >
              {s.eyebrow}
            </p>
          )}
          <h1
            {...styledTextProps(s, "title")}
            className="hero-text-rise mt-3 max-w-3xl font-display text-4xl font-extrabold uppercase leading-[1.08] md:text-6xl"
            style={{ ...styledTextProps(s, "title").style, animationDelay: fromBridge ? "340ms" : "150ms" }}
          >
            {s.title}
          </h1>
          {s.text && (
            <p
              {...styledTextProps(s, "text")}
              className="hero-text-rise mt-4 max-w-xl text-sm leading-relaxed text-ink-foreground/85 md:text-base"
              style={{ ...styledTextProps(s, "text").style, animationDelay: fromBridge ? "420ms" : "230ms" }}
            >
              {s.text}
            </p>
          )}
          <div
            className="hero-text-rise mt-7"
            style={{ animationDelay: fromBridge ? "500ms" : "310ms" }}
          >
            <Link
              to="/products"
              search={{ world: "space" }}
              {...styledTextProps(s, "ctaLabel")}
              className="btn-tactile group inline-flex items-center gap-2 rounded-full bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground hover:scale-[1.02]"
            >
              {s.ctaLabel || "Shop Space"}{" "}
              <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5" />
            </Link>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-12 md:px-6 md:py-20">
        <div className="grid items-start gap-6 md:grid-cols-[1fr_1.15fr_auto]">
          <div>
            <h2
              {...styledTextProps(s, "editTitle")}
              className="text-3xl font-extrabold uppercase md:text-4xl"
            >
              {s.editTitle || c.editTitle}
            </h2>
            <p
              {...styledTextProps(s, "editSubtitle")}
              className="mt-2 text-sm text-muted-foreground"
            >
              {s.editSubtitle || c.editSubtitle}
            </p>
          </div>
          <div className="max-w-md">
            <p
              {...styledTextProps(s, "philosophyTitle")}
              className="text-xs font-bold uppercase tracking-widest"
            >
              {s.philosophyTitle || c.philosophyTitle}
            </p>
            <p
              {...styledTextProps(s, "philosophyText")}
              className="mt-2 text-sm text-muted-foreground"
            >
              {s.philosophyText || c.philosophyText}
            </p>
          </div>
          <Link
            to="/products"
            search={{ world: "space", featured: true }}
            {...styledTextProps(s, "editButton")}
            className="inline-flex shrink-0 items-center gap-2 justify-self-start rounded-full border border-foreground px-5 py-2 text-sm md:justify-self-end"
          >
            {s.editButton || c.editButton || "Best Sellers"} <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
        <CenterRail
          className="-mx-4 mt-6 md:-mx-6 md:mt-10"
          itemClass="w-[70%] md:w-[44%] lg:w-[36%]"
          edgeClass="w-[15%] md:w-[28%] lg:w-[32%]"
        >
          {edit.map((p) => (
            <ProductCard
              key={p.slug}
              slug={p.slug}
              name={p.name}
              note={p.note}
              price={p.price}
              image={p.image}
            />
          ))}
        </CenterRail>
      </section>

      <MarqueeStrip
        text={s.marquee || c.marquee}
        speedPxPerSec={s.marqueeSpeed || c.marqueeSpeed}
        style={styledTextProps(s, "marquee").style}
      />

      <section className="mx-auto max-w-7xl px-4 pt-6 md:px-6 md:pt-20">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-4 md:flex md:justify-between md:gap-6">
          <div className="min-w-0">
            <h2
              {...styledTextProps(s, "categoriesTitle")}
              className="text-3xl font-extrabold uppercase md:text-4xl"
            >
              {s.categoriesTitle || "Shop by Category"}
            </h2>
            <p
              {...styledTextProps(s, "categoriesSubtitle")}
              className="mt-2 text-sm text-muted-foreground"
            >
              {s.categoriesSubtitle || c.categorySubtitle}
            </p>
          </div>
          <Link
            to="/products"
            search={{ world: "space" }}
            {...styledTextProps(s, "categoriesButton")}
            className="inline-flex shrink-0 items-center gap-2 rounded-full border border-foreground px-4 py-2 text-xs md:px-5 md:text-sm"
          >
            {s.categoriesButton || c.categoryButton} <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
        <CenterRail
          className="-mx-4 mt-4 md:-mx-6 md:mt-10"
          itemClass="w-[55%] md:w-[40%] lg:w-[32%]"
          edgeClass="w-[22.5%] md:w-[30%] lg:w-[34%]"
          start={Math.max(
            cats.findIndex((x) => /collect/i.test(x.name)),
            0,
          )}
        >
          {cats.map((x) => (
            <Link
              key={x.id}
              to="/products"
              search={{ world: "space", category: x.name }}
              className="block"
            >
              <img
                src={x.image}
                alt={x.name}
                loading="lazy"
                className="aspect-[3/4] w-full rounded-xl object-cover"
              />
              <p className="mt-3 font-display text-sm font-semibold">{x.name}</p>
            </Link>
          ))}
        </CenterRail>
      </section>

      <section className="py-14 md:py-20">
        <div className="mx-auto max-w-7xl px-4 md:px-6">
          <h2
            {...styledTextProps(s, "livingTitle")}
            className="max-w-xl text-left text-3xl font-bold md:text-4xl"
          >
            {livingTitle}
          </h2>
        </div>
        {livingImage && (
          <div className="mx-auto mt-8 max-w-7xl px-4 md:mt-10 md:px-6">
            <img
              src={img(livingImage)}
              alt={livingTitle}
              loading="lazy"
              width={1600}
              height={768}
              className="aspect-[25/12] w-full rounded-2xl object-cover"
            />
          </div>
        )}
      </section>
      <InstagramStrip />
    </Page>
  );
}
