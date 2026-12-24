import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { useEffect, useState } from "react";
import { MarqueeStrip } from "@/components/marquee-strip";
import { Page } from "@/components/site";
import { CenterRail } from "@/components/center-rail";
import { InstagramStrip } from "@/components/instagram-strip";
import { ProductRail } from "@/components/worlds";
import { inWorld, worldCategories } from "@/lib/catalog";
import { styledTextProps } from "@/lib/cms-typography";
import { img } from "@/lib/media";
import { useSite } from "@/lib/site";
import { setWorld } from "@/lib/world";
import { useWorldTransition } from "@/components/motion";

export const Route = createFileRoute("/culture")({
  head: () => ({
    meta: [
      { title: "Culture — Collectibles & Quirky Desk Pieces | Layer & Loop" },
      {
        name: "description",
        content:
          "Pop collectibles, figurines, quirky desk organisers and statement pieces, 3D printed in our studio.",
      },
      { property: "og:title", content: "Culture by Layer & Loop" },
      { property: "og:description", content: "Loud little objects for your desk and shelf." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: CulturePage,
});

function CulturePage() {
  const { arrivingWorld, clearArrival } = useWorldTransition();
  const [enteredFromBridge] = useState(() => arrivingWorld === "culture");
  const fromBridge = arrivingWorld === "culture";
  useEffect(() => {
    setWorld("culture");
    if (fromBridge) {
      const id = window.setTimeout(() => clearArrival("culture"), 850);
      return () => window.clearTimeout(id);
    }
  }, [fromBridge, clearArrival]);
  const site = useSite();
  const c = site.content("culture");
  const products = inWorld(site.products, "culture");
  const drops = (
    products.some((p) => p.drop)
      ? products.filter((p) => p.drop)
      : products.some((p) => p.featured)
        ? products.filter((p) => p.featured)
        : products
  ).slice(0, 8);
  const cats = worldCategories(site.categories, site.products, "culture");
  const dropsIdx = drops.findIndex((p) => p.slug === "pit-stop-pen-stack");
  const dropsStart =
    dropsIdx > 0 && dropsIdx < drops.length - 1 ? dropsIdx : Math.floor((drops.length - 1) / 2);
  const catsIdx = cats.findIndex((x) => /quirky/i.test(x.name));
  const catsStart =
    catsIdx > 0 && catsIdx < cats.length - 1 ? catsIdx : Math.floor((cats.length - 1) / 2);

  return (
    <Page>
      <section
        data-world-hero=""
        className="relative h-[70svh] min-h-[460px] max-h-[760px] w-full overflow-hidden bg-ink text-ink-foreground"
      >
        <img
          src={img(c.image)}
          alt={c.title}
          className={`absolute inset-0 h-full w-full object-cover ${enteredFromBridge ? "" : "hero-settle-culture"}`}
        />
        <div className="absolute inset-0 bg-gradient-to-t from-ink/90 via-ink/45 to-ink/25" />
        <div className="relative mx-auto flex h-full max-w-7xl flex-col justify-end px-6 pb-12 pt-16 md:px-12 md:pb-16">
          <div
            className="hero-text-rise flex flex-wrap items-center gap-3"
            style={{ animationDelay: fromBridge ? "240ms" : "70ms" }}
          >
            {c.eyebrow && (
              <p
                {...styledTextProps(c, "eyebrow")}
                className="inline-block -rotate-2 rounded-md bg-pop-orange px-3 py-1 text-xs font-extrabold uppercase tracking-widest text-foreground"
              >
                {c.eyebrow}
              </p>
            )}
            {c.dropsTag && (
              <span
                {...styledTextProps(c, "dropsTag")}
                className="inline-block rotate-1 rounded-full bg-pop-blue px-3 py-1 text-[11px] font-bold uppercase tracking-widest text-pop-blue-foreground"
              >
                {c.dropsTag}
              </span>
            )}
          </div>
          <h1
            {...styledTextProps(c, "title")}
            className="hero-text-rise mt-5 max-w-3xl font-display text-4xl font-extrabold uppercase leading-[1.18] md:text-6xl md:leading-[1.14]"
            style={{ ...styledTextProps(c, "title").style, animationDelay: fromBridge ? "320ms" : "140ms" }}
          >
            {c.title}
          </h1>
          {c.text && (
            <p
              {...styledTextProps(c, "text")}
              className="hero-text-rise mt-5 max-w-xl text-sm leading-relaxed text-ink-foreground/85 md:text-base"
              style={{ ...styledTextProps(c, "text").style, animationDelay: fromBridge ? "400ms" : "220ms" }}
            >
              {c.text}
            </p>
          )}
          <div
            className="hero-text-rise mt-7"
            style={{ animationDelay: fromBridge ? "480ms" : "300ms" }}
          >
            <Link
              to="/products"
              search={{ world: "culture" }}
              {...styledTextProps(c, "ctaLabel")}
              className="btn-tactile group inline-flex items-center gap-2 rounded-full bg-pop-blue px-6 py-3 text-sm font-semibold text-pop-blue-foreground hover:scale-[1.02]"
            >
              {c.ctaLabel || "Shop all Culture"}{" "}
              <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5" />
            </Link>
          </div>
        </div>
      </section>

      {drops.length > 0 && (
        <section className="mx-auto max-w-7xl px-4 py-14 md:px-6 md:py-20">
          <div className="grid items-start gap-6 md:grid-cols-[1fr_1.15fr_auto]">
            <div>
              <h2
                {...styledTextProps(c, "dropsTitle")}
                className="text-3xl font-extrabold uppercase leading-[1.2] md:text-4xl"
              >
                {c.dropsTitle}
              </h2>
              {c.dropsSubtitle && (
                <p
                  {...styledTextProps(c, "dropsSubtitle")}
                  className="mt-2 text-sm text-muted-foreground"
                >
                  {c.dropsSubtitle}
                </p>
              )}
            </div>
            {(c.philosophyTitle || c.philosophyText) && (
              <div className="max-w-md">
                {c.philosophyTitle && (
                  <p
                    {...styledTextProps(c, "philosophyTitle")}
                    className="text-xs font-bold uppercase tracking-widest"
                  >
                    {c.philosophyTitle}
                  </p>
                )}
                {c.philosophyText && (
                  <p
                    {...styledTextProps(c, "philosophyText")}
                    className="mt-2 text-sm text-muted-foreground"
                  >
                    {c.philosophyText}
                  </p>
                )}
              </div>
            )}
            <Link
              to="/products"
              search={{ world: "culture" }}
              {...styledTextProps(c, "dropsButton")}
              className="inline-flex shrink-0 items-center gap-2 justify-self-start rounded-full border-2 border-pop-blue px-5 py-2 text-sm font-semibold md:justify-self-end"
            >
              {c.dropsButton || "Best Sellers"} <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
          <ProductRail products={drops} tag={c.dropsTag} start={dropsStart} />
        </section>
      )}

      {c.ticker && (
        <MarqueeStrip
          text={c.ticker}
          speedPxPerSec={c.tickerSpeed}
          className="bg-pop-blue py-3.5 text-pop-blue-foreground"
          textClassName="font-display text-lg font-extrabold uppercase"
          style={styledTextProps(c, "ticker").style}
        />
      )}

      {cats.length > 0 && (
        <section className="mx-auto max-w-7xl px-4 py-14 md:px-6 md:py-20">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <h2
              {...styledTextProps(c, "categoriesTitle")}
              className="text-3xl font-extrabold uppercase leading-[1.2] md:text-4xl"
            >
              {c.categoriesTitle || "Shop by Category"}
            </h2>
            <Link
              to="/products"
              search={{ world: "culture" }}
              {...styledTextProps(c, "categoriesButton")}
              className="inline-flex items-center gap-2 rounded-full border-2 border-pop-blue px-5 py-2 text-sm font-semibold"
            >
              {c.categoriesButton || "Shop all"} <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
          <CenterRail
            className="-mx-4 mt-8 md:-mx-6 md:mt-10"
            itemClass="w-[58%] md:w-[40%] lg:w-[32%]"
            edgeClass="w-[21%] md:w-[30%] lg:w-[34%]"
            start={catsStart}
          >
            {cats.map((x) => (
              <Link
                key={x.id}
                to="/products"
                search={{ world: "culture", category: x.name }}
                className="group block"
              >
                <div className="overflow-hidden rounded-2xl bg-card">
                  {x.image ? (
                    <img
                      src={x.image}
                      alt={x.name}
                      loading="lazy"
                      className="aspect-[3/4] w-full object-cover transition-transform duration-500 group-hover:scale-105"
                    />
                  ) : (
                    <div className="flex aspect-[3/4] w-full items-center justify-center bg-ink p-6 text-center text-ink-foreground">
                      <span className="font-display text-2xl font-extrabold uppercase">
                        {x.name}
                      </span>
                    </div>
                  )}
                </div>
                <p className="mt-3 font-display text-sm font-bold uppercase tracking-wide">
                  {x.name}
                </p>
              </Link>
            ))}
          </CenterRail>
        </section>
      )}

      {c.showcase && (
        <section className="py-14 md:py-20">
          <div className="mx-auto max-w-7xl px-4 md:px-6">
            <h2
              {...styledTextProps(c, "livingTitle")}
              className="max-w-xl text-left text-3xl font-bold leading-[1.2] md:text-4xl"
            >
              {c.livingTitle}
            </h2>
          </div>
          <div className="mx-auto mt-8 max-w-7xl px-4 md:mt-10 md:px-6">
            <img
              src={img(c.showcase)}
              alt={c.livingTitle}
              loading="lazy"
              width={1600}
              height={768}
              className="aspect-[25/12] w-full rounded-2xl object-cover"
            />
          </div>
        </section>
      )}

      <InstagramStrip />
    </Page>
  );
}
