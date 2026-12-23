import { Link, useNavigate } from "@tanstack/react-router";
import { ArrowRight, ChevronLeft, ChevronRight, MousePointerClick } from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { CenterRail } from "@/components/center-rail";
import { CustomWorkflowPreview } from "@/components/custom-workflow-preview";
import { ProductCard } from "@/components/site";
import { Button } from "@/components/ui/button";
import type { World } from "@/lib/catalog";
import { styledTextProps } from "@/lib/cms-typography";
import { img } from "@/lib/media";
import { useContent } from "@/lib/site";
import { setWorld, useActiveWorld } from "@/lib/world";

/** Small SPACE | CULTURE pill. Highlights only on Space/Culture routes; tours with a cursor elsewhere. */
export function WorldSwitch({ compact = false }: { compact?: boolean }) {
  const world = useActiveWorld();
  const navigate = useNavigate();
  const pick = (w: World) => {
    setWorld(w);
    navigator.vibrate?.(8);
    navigate({ to: w === "space" ? "/space" : "/culture" });
  };
  const btn = (w: World, label: string) => {
    const active =
      world === w
        ? w === "culture"
          ? "bg-pop-blue text-pop-blue-foreground"
          : "bg-ink-foreground text-ink"
        : world === null
          ? w === "culture"
            ? "text-ink-muted animate-world-hint-culture hover:text-ink-foreground"
            : "text-ink-muted animate-world-hint-space hover:text-ink-foreground"
          : "text-ink-muted hover:text-ink-foreground";
    return (
      <button
        type="button"
        aria-pressed={world === w}
        onClick={() => pick(w)}
        className={`relative rounded-full px-3 py-1 font-display font-semibold uppercase tracking-widest transition-colors duration-300 ${compact ? "text-[10px]" : "text-[11px]"} ${active}`}
      >
        {label}
      </button>
    );
  };
  return (
    <div
      role="group"
      aria-label="Choose a world"
      className={`group relative inline-flex items-center gap-0.5 rounded-full border border-ink-line bg-ink p-0.5 ${world === null ? "animate-world-pulse" : ""}`}
    >
      {btn("space", "Space")}
      {btn("culture", "Culture")}
      {world === null && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-[62%] z-10 transition-opacity duration-200 group-hover:opacity-0 motion-reduce:hidden animate-world-cursor"
        >
          <span className="absolute left-0.5 top-0.5 h-3.5 w-3.5 rounded-full border border-primary/90 animate-world-ripple" />
          <svg
            viewBox="0 0 24 24"
            className="relative h-4 w-4 drop-shadow-[0_2px_4px_rgba(0,0,0,0.85)]"
            fill="none"
          >
            <path
              d="M4 2.5L20 11.2L12.6 13.4L9.5 20.5L4 2.5Z"
              fill="var(--ink-foreground)"
              stroke="var(--ink)"
              strokeWidth="1.75"
              strokeLinejoin="round"
            />
          </svg>
        </span>
      )}
    </div>
  );
}

/** Image or looping video for a CMS media slot. */
export function Media({
  image,
  video,
  alt,
  className = "",
}: {
  image: string;
  video?: string;
  alt: string;
  className?: string;
}) {
  return video ? (
    <video
      src={video}
      poster={img(image)}
      autoPlay
      muted
      loop
      playsInline
      aria-label={alt}
      className={className}
    />
  ) : (
    <img src={img(image)} alt={alt} loading="lazy" className={className} />
  );
}

/** The hook slide: drag or move across to grow one world over the other. */
export function TwoWorlds() {
  const c = useContent("home");
  const navigate = useNavigate();
  const box = useRef<HTMLDivElement>(null);
  const [split, setSplit] = useState(50);
  const [touched, setTouched] = useState(false);
  const move = (clientX: number) => {
    const r = box.current?.getBoundingClientRect();
    if (!r) return;
    setSplit(Math.min(85, Math.max(15, ((clientX - r.left) / r.width) * 100)));
    setTouched(true);
  };
  useEffect(() => {
    if (touched || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let t = 0;
    const id = setInterval(() => {
      t += 0.06;
      setSplit(50 + Math.sin(t) * 8);
    }, 50);
    return () => clearInterval(id);
  }, [touched]);
  const enter = (w: World) => {
    setWorld(w);
    navigate({ to: w === "space" ? "/space" : "/culture" });
  };
  const side = split < 50 ? "culture" : "space";
  return (
    <div
      ref={box}
      onPointerMove={(e) => move(e.clientX)}
      onPointerDown={(e) => move(e.clientX)}
      className="relative h-full w-full touch-pan-y select-none overflow-hidden bg-ink"
      data-testid="two-worlds"
    >
      <img
        src={img(c.spaceImage)}
        alt={c.spaceLabel}
        draggable={false}
        className="absolute inset-0 h-full w-full object-cover"
      />
      <div className="absolute inset-0" style={{ clipPath: `inset(0 0 0 ${split}%)` }}>
        <img
          src={img(c.cultureImage)}
          alt={c.cultureLabel}
          draggable={false}
          className="absolute inset-0 h-full w-full object-cover"
        />
        <div className="absolute inset-0 bg-pop-blue/15 mix-blend-multiply" />
      </div>
      <div
        className="pointer-events-none absolute inset-y-0 w-0.5 bg-ink-foreground/90 shadow-[0_0_24px_var(--pop-orange)]"
        style={{ left: `${split}%` }}
      >
        <span className="absolute left-1/2 top-1/2 flex h-12 w-12 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-ink-foreground bg-ink/80 text-ink-foreground shadow-lg backdrop-blur">
          {!touched && (
            <span className="absolute -inset-2 rounded-full border border-ink-foreground/50 animate-ping motion-reduce:hidden" />
          )}
          <ChevronLeft className="h-4 w-4" />
          <ChevronRight className="h-4 w-4" />
        </span>
        {!touched && (
          <span
            {...styledTextProps(c, "dragHint")}
            className="absolute left-1/2 top-[calc(50%+2.4rem)] inline-flex -translate-x-1/2 items-center gap-1.5 whitespace-nowrap rounded-full border border-ink-foreground/30 bg-ink/85 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-ink-foreground shadow-md backdrop-blur"
          >
            <MousePointerClick className="h-3 w-3 text-primary" /> {c.dragHint || "Drag or tap"}
          </span>
        )}
      </div>
      <div className="pointer-events-none absolute inset-x-0 top-0 bg-gradient-to-b from-ink/80 to-transparent px-6 pb-16 pt-8 text-center text-ink-foreground md:pt-12">
        <h1
          {...styledTextProps(c, "worldsTitle")}
          className="whitespace-pre-line font-display text-3xl font-extrabold uppercase leading-[1.05] md:text-6xl"
        >
          {c.worldsTitle}
        </h1>
        <p
          {...styledTextProps(c, "worldsHint")}
          className="mt-3 text-xs uppercase tracking-[0.3em] text-ink-foreground/80"
        >
          {c.worldsHint}
        </p>
      </div>
      <button
        type="button"
        onClick={() => enter("space")}
        className={`absolute bottom-6 left-4 rounded-2xl border border-ink-foreground/20 bg-ink/80 px-4 py-3 text-left text-ink-foreground backdrop-blur transition-all hover:border-ink-foreground md:bottom-10 md:left-10 md:px-6 md:py-4 ${side === "space" ? "scale-105" : "opacity-85 hover:opacity-100"}`}
      >
        <span
          {...styledTextProps(c, "spaceLabel")}
          className="block font-display text-xl font-extrabold uppercase md:text-3xl"
        >
          {c.spaceLabel}
        </span>
        <span
          {...styledTextProps(c, "spaceLine")}
          className="hidden text-xs text-ink-muted md:block"
        >
          {c.spaceLine}
        </span>
        <span
          {...styledTextProps(c, "spaceButton")}
          className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-ink-foreground px-2.5 py-0.5 text-[11px] font-semibold text-ink"
        >
          {c.spaceButton || "Enter Space"} <ArrowRight className="h-3 w-3" />
        </span>
      </button>
      <button
        type="button"
        onClick={() => enter("culture")}
        className={`absolute bottom-6 right-4 rounded-2xl bg-pop-blue px-4 py-3 text-right text-pop-blue-foreground shadow-lg transition-all md:bottom-10 md:right-10 md:px-6 md:py-4 ${side === "culture" ? "scale-105 -rotate-2" : "opacity-85 hover:opacity-100"}`}
      >
        <span
          {...styledTextProps(c, "cultureLabel")}
          className="block font-display text-xl font-extrabold uppercase md:text-3xl"
        >
          {c.cultureLabel}
        </span>
        <span
          {...styledTextProps(c, "cultureLine")}
          className="hidden text-xs opacity-80 md:block"
        >
          {c.cultureLine}
        </span>
        <span
          {...styledTextProps(c, "cultureButton")}
          className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-pop-orange px-2.5 py-0.5 text-[11px] font-semibold text-foreground"
        >
          {c.cultureButton || "Enter Culture"} <ArrowRight className="h-3 w-3" />
        </span>
      </button>
    </div>
  );
}

/** Full-width swipeable rail with bidirectional infinite wrap-around looping. */
export function FullRail({
  items,
  label,
  dark = false,
  inset = false,
}: {
  items: ((on: boolean) => ReactNode)[];
  label: string;
  dark?: boolean;
  inset?: boolean;
}) {
  const count = items.length;
  const loopable = count > 1;
  const slots = loopable ? [items[count - 1]!, ...items, items[0]!] : items;

  const track = useRef<HTMLDivElement>(null);
  const [slot, setSlot] = useState(loopable ? 1 : 0);
  const slotRef = useRef(loopable ? 1 : 0);
  const suppressUntil = useRef(0);
  const settleTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const snapTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const drag = useRef<{ x: number; left: number; startSlot: number; moved: boolean } | null>(null);

  const jumpSlot = (target: number) => {
    const t = track.current;
    if (!t || !t.clientWidth) return;
    slotRef.current = target;
    setSlot(target);
    suppressUntil.current = Date.now() + 180;
    const prevSnap = t.style.scrollSnapType;
    t.style.scrollSnapType = "none";
    t.scrollLeft = target * t.clientWidth;
    requestAnimationFrame(() => {
      if (track.current) track.current.style.scrollSnapType = prevSnap;
    });
  };

  const scheduleNormalize = (delay = 160) => {
    clearTimeout(settleTimer.current);
    if (!loopable) return;
    settleTimer.current = setTimeout(() => {
      const cur = slotRef.current;
      if (cur === 0) jumpSlot(count);
      else if (cur >= count + 1) jumpSlot(1);
    }, delay);
  };

  const goSlot = (target: number, smooth = true) => {
    const t = track.current;
    if (!t || !count) return;
    if (!loopable) {
      jumpSlot(0);
      return;
    }
    clearTimeout(snapTimer.current);
    const clamped = Math.max(0, Math.min(slots.length - 1, target));
    if (!smooth) {
      jumpSlot(clamped);
      return;
    }
    slotRef.current = clamped;
    setSlot(clamped);
    suppressUntil.current = Date.now() + 340;
    t.scrollTo({ left: clamped * t.clientWidth, behavior: "smooth" });
    if (clamped === 0 || clamped === slots.length - 1) {
      scheduleNormalize(420);
    }
  };

  useEffect(() => {
    if (!loopable) return;
    jumpSlot(1);
    const raf = requestAnimationFrame(() => jumpSlot(1));
    return () => cancelAnimationFrame(raf);
  }, [count, loopable]);

  useEffect(() => {
    const t = track.current;
    if (!t) return;
    let lastW = t.clientWidth;
    const ro = new ResizeObserver(() => {
      if (!t.clientWidth || Math.abs(t.clientWidth - lastW) < 2) return;
      lastW = t.clientWidth;
      jumpSlot(slotRef.current);
    });
    ro.observe(t);
    return () => {
      ro.disconnect();
      clearTimeout(settleTimer.current);
      clearTimeout(snapTimer.current);
    };
  }, [count]);

  const snapIfMisaligned = () => {
    const t = track.current;
    if (!t || !t.clientWidth || drag.current) return;
    const nearest = Math.max(0, Math.min(slots.length - 1, Math.round(t.scrollLeft / t.clientWidth)));
    const offset = Math.abs(t.scrollLeft - nearest * t.clientWidth);
    if (offset > 2) {
      goSlot(nearest, true);
    } else if (loopable && (nearest === 0 || nearest >= count + 1)) {
      jumpSlot(nearest === 0 ? count : 1);
    }
  };

  const onScroll = () => {
    const t = track.current;
    if (!t || !t.clientWidth || Date.now() < suppressUntil.current) return;
    const nextSlot = Math.max(0, Math.min(slots.length - 1, Math.round(t.scrollLeft / t.clientWidth)));
    slotRef.current = nextSlot;
    setSlot(nextSlot);
    clearTimeout(snapTimer.current);
    snapTimer.current = setTimeout(snapIfMisaligned, 140);
    if (loopable && (nextSlot === 0 || nextSlot >= count + 1)) {
      scheduleNormalize(220);
    }
  };

  const logicalIndex = loopable
    ? slot === 0
      ? count - 1
      : slot >= count + 1
        ? 0
        : slot - 1
    : 0;

  const hoverArrow = dark
    ? "border-ink-foreground/25 bg-ink/80 text-ink-foreground hover:bg-ink"
    : "border-border/70 bg-background/90 text-foreground hover:bg-background";

  return (
    <div className={`relative ${inset ? "mx-auto max-w-7xl px-4 md:px-6" : ""}`} aria-label={label}>
      <div className="group/rail relative">
        <div
          ref={track}
          onScroll={onScroll}
          onPointerDown={(e) => {
            if (e.pointerType !== "mouse" || !loopable) return;
            clearTimeout(settleTimer.current);
            clearTimeout(snapTimer.current);
            drag.current = {
              x: e.clientX,
              left: e.currentTarget.scrollLeft,
              startSlot: slotRef.current,
              moved: false,
            };
          }}
          onPointerMove={(e) => {
            const d = drag.current;
            if (!d || !e.buttons) return;
            if (Math.abs(e.clientX - d.x) > 6) {
              d.moved = true;
              e.currentTarget.style.scrollSnapType = "none";
              e.currentTarget.scrollLeft = d.left - (e.clientX - d.x);
            }
          }}
          onPointerUp={(e) => {
            const d = drag.current;
            if (!d) return;
            drag.current = null;
            e.currentTarget.style.scrollSnapType = "";
            const dx = d.x - e.clientX;
            const threshold = Math.min(64, Math.max(28, e.currentTarget.clientWidth * 0.1));
            if (Math.abs(dx) >= threshold) {
              goSlot(d.startSlot + (dx > 0 ? 1 : -1), true);
            } else {
              goSlot(d.startSlot, true);
            }
          }}
          onPointerLeave={(e) => {
            const d = drag.current;
            if (!d) return;
            drag.current = null;
            e.currentTarget.style.scrollSnapType = "";
            const dx = d.x - e.clientX;
            const threshold = Math.min(64, Math.max(28, e.currentTarget.clientWidth * 0.1));
            if (Math.abs(dx) >= threshold) {
              goSlot(d.startSlot + (dx > 0 ? 1 : -1), true);
            } else {
              goSlot(d.startSlot, true);
            }
          }}
          onClickCapture={(e) => {
            if (drag.current?.moved) {
              e.preventDefault();
              e.stopPropagation();
            }
          }}
          onDragStart={(e) => e.preventDefault()}
          className="flex snap-x snap-mandatory overflow-x-auto [scrollbar-width:none] md:cursor-grab md:active:cursor-grabbing"
        >
          {slots.map((r, s) => {
            const itemLogical = loopable
              ? s === 0
                ? count - 1
                : s >= count + 1
                  ? 0
                  : s - 1
              : s;
            return (
              <div key={s} className="w-full shrink-0 snap-center snap-always">
                {r(itemLogical === logicalIndex)}
              </div>
            );
          })}
        </div>
        {loopable && (
          <>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Previous"
              title="Previous"
              onClick={() => goSlot(slotRef.current - 1, true)}
              className={`pointer-events-none absolute left-3 top-1/2 z-20 hidden h-10 w-10 -translate-y-1/2 rounded-full border opacity-0 shadow-lg backdrop-blur-sm transition-opacity duration-200 group-hover/rail:pointer-events-auto group-hover/rail:opacity-100 focus-visible:pointer-events-auto focus-visible:opacity-100 md:inline-flex ${hoverArrow}`}
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Next"
              title="Next"
              onClick={() => goSlot(slotRef.current + 1, true)}
              className={`pointer-events-none absolute right-3 top-1/2 z-20 hidden h-10 w-10 -translate-y-1/2 rounded-full border opacity-0 shadow-lg backdrop-blur-sm transition-opacity duration-200 group-hover/rail:pointer-events-auto group-hover/rail:opacity-100 focus-visible:pointer-events-auto focus-visible:opacity-100 md:inline-flex ${hoverArrow}`}
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </>
        )}
      </div>
      {loopable && (
        <div className="mt-4 flex items-center justify-center gap-3">
          {items.map((_, n) => (
            <button
              key={n}
              type="button"
              aria-label={`Slide ${n + 1}`}
              onClick={() => goSlot(n + 1, true)}
              className={`h-1.5 rounded-full transition-all ${n === logicalIndex ? "w-6 bg-primary" : `w-1.5 ${dark ? "bg-ink-foreground/40" : "bg-foreground/30"}`}`}
            />
          ))}
        </div>
      )}
    </div>
  );
}

/** Interactive Two Worlds split hero on the landing homepage. */
export function CoverCarousel() {
  return (
    <section className="h-[78svh] min-h-[480px] bg-ink md:h-[calc(100svh-72px)]">
      <TwoWorlds />
    </section>
  );
}

/** Two panels: Space on the left, Culture on the right — sized to fit comfortably in one 13-inch laptop screen. */
export function WorldPanels({ dark = false }: { dark?: boolean }) {
  const c = useContent("home");
  const panel = (
    w: World,
    label: string,
    line: string,
    image: string,
    labelKey: string,
    lineKey: string,
  ) => (
    <Link
      to={w === "space" ? "/space" : "/culture"}
      onClick={() => setWorld(w)}
      className="group relative block overflow-hidden rounded-2xl border border-ink-line/40"
    >
      <img
        src={img(image)}
        alt={label}
        loading="lazy"
        className="aspect-[16/10] max-h-[54svh] w-full object-cover transition-transform duration-700 group-hover:scale-[1.03]"
      />
      <div
        className={`absolute inset-0 ${w === "culture" ? "bg-gradient-to-t from-pop-blue/80 to-transparent" : "bg-gradient-to-t from-ink/85 to-transparent"}`}
      />
      <div
        className={`absolute inset-x-5 bottom-5 flex items-end justify-between gap-3 ${w === "culture" ? "text-pop-blue-foreground" : "text-ink-foreground"}`}
      >
        <div>
          <p
            {...styledTextProps(c, labelKey)}
            className="font-display text-2xl font-extrabold uppercase md:text-4xl"
          >
            {label}
          </p>
          <p {...styledTextProps(c, lineKey)} className="mt-1 text-xs opacity-85 md:text-sm">
            {line}
          </p>
        </div>
        <span
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${w === "culture" ? "bg-pop-orange text-foreground" : "bg-ink-foreground text-ink"}`}
        >
          <ArrowRight className="h-4 w-4" />
        </span>
      </div>
    </Link>
  );
  return (
    <section
      className={dark ? "bg-ink text-ink-foreground" : ""}
    >
      <div className="mx-auto max-w-7xl px-4 py-8 md:px-6 md:py-10">
        <h2
          {...styledTextProps(c, "chooseTitle")}
          className="text-3xl font-extrabold uppercase md:text-4xl"
        >
          {c.chooseTitle}
        </h2>
        <p
          {...styledTextProps(c, "chooseSubtitle")}
          className={`mt-2 max-w-xl text-sm ${dark ? "text-ink-muted" : "text-muted-foreground"}`}
        >
          {c.chooseSubtitle}
        </p>
        <div className="mt-6 grid gap-4 md:grid-cols-2 md:gap-6">
          {panel("space", c.spaceLabel, c.spaceLine, c.spaceImage, "spaceLabel", "spaceLine")}
          {panel(
            "culture",
            c.cultureLabel,
            c.cultureLine,
            c.cultureImage,
            "cultureLabel",
            "cultureLine",
          )}
        </div>
      </div>
    </section>
  );
}

export function StudioProjects() {
  const c = useContent("home");
  return (
    <section id="studio-projects" className="bg-ink py-14 text-ink-foreground md:py-20">
      <div className="mx-auto max-w-7xl px-4 md:px-6">
        <h2
          {...styledTextProps(c, "projectsTitle")}
          className="text-3xl font-extrabold uppercase md:text-4xl"
        >
          {c.projectsTitle}
        </h2>
        <p
          {...styledTextProps(c, "projectsSubtitle")}
          className="mt-2 max-w-xl text-sm text-ink-muted"
        >
          {c.projectsSubtitle}
        </p>
      </div>
      <div className="mt-8">
        <FullRail
          dark
          label={c.projectsTitle}
          items={c.projects.map((p) => () => (
            <div className="relative">
              <Media
                image={p.image}
                video={p.video}
                alt={p.name}
                className="h-[60svh] min-h-[360px] w-full object-cover"
              />
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-ink/85 to-transparent px-6 pb-8 pt-20 md:px-12">
                <p className="font-display text-2xl font-semibold md:text-3xl">{p.name}</p>
                <p className="mt-1 max-w-lg text-sm text-ink-foreground/80">{p.text}</p>
              </div>
            </div>
          ))}
        />
      </div>
    </section>
  );
}

/** Cover CTA card on the landing homepage with an interactive screen-recorded workflow preview linking to /custom. */
export function CustomStudioSection() {
  const c = useContent("home");
  if (!c.customTitle && !c.customImage && !c.customVideo) return null;

  return (
    <section className="bg-ink py-12 text-ink-foreground md:py-16">
      <div className="mx-auto max-w-7xl px-4 md:px-6">
        <Link
          to="/custom"
          className="group relative block overflow-hidden rounded-2xl border border-ink-line bg-ink-soft"
        >
          <div className="grid items-center md:grid-cols-[1.15fr_1fr]">
            <CustomWorkflowPreview
              video={c.customVideo || undefined}
              poster={c.customImage ? img(c.customImage) : undefined}
              title={c.customTitle}
            />
            <div className="p-6 md:p-10 lg:p-12">
              <p
                {...styledTextProps(c, "customEyebrow")}
                className="text-xs font-bold uppercase tracking-[0.25em] text-primary"
              >
                {c.customEyebrow || "Custom"}
              </p>
              <h2
                {...styledTextProps(c, "customTitle")}
                className="mt-3 whitespace-pre-line font-display text-3xl font-extrabold uppercase leading-[1.08] md:text-4xl"
              >
                {c.customTitle}
              </h2>
              {c.customText && (
                <p
                  {...styledTextProps(c, "customText")}
                  className="mt-4 max-w-md text-sm leading-relaxed text-ink-muted"
                >
                  {c.customText}
                </p>
              )}
              <span
                {...styledTextProps(c, "customButton")}
                className="mt-7 inline-flex items-center gap-2 rounded-full bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground transition-transform group-hover:translate-x-0.5"
              >
                {c.customButton || "Open Custom"} <ArrowRight className="h-4 w-4" />
              </span>
            </div>
          </div>
        </Link>
      </div>
    </section>
  );
}

const DOODLES: ReactNode[] = [
  <>
    <path d="M20 90 q30 -50 60 0 t60 0" />
    <circle cx="160" cy="40" r="14" />
    <path d="M150 70 l20 -6" />
  </>,
  <>
    <rect x="30" y="30" width="120" height="80" rx="6" />
    <line x1="45" y1="55" x2="130" y2="55" />
    <line x1="45" y1="75" x2="110" y2="75" />
    <line x1="45" y1="95" x2="90" y2="95" />
  </>,
  <>
    <path d="M60 110 l40 -80 l40 80 z" />
    <path d="M60 110 q40 20 80 0" />
    <path d="M100 30 v80" />
  </>,
  <>
    <path d="M40 40 h120 M40 60 h120 M40 80 h120 M40 100 h120" />
    <path d="M170 30 l-20 90" />
  </>,
  <>
    <rect x="50" y="20" width="100" height="100" rx="8" />
    <path d="M70 100 q30 -60 60 0" />
    <circle cx="100" cy="60" r="6" />
  </>,
  <>
    <path d="M40 100 q20 -70 60 -70 t60 70" />
    <path d="M30 105 h140" />
    <path d="M150 30 l10 10 l15 -20" />
  </>,
];

/** Six making steps as hand-drawn cards; the sketch draws itself as each card comes into view. Used on home and About. */
export function DesignProcess({ dark = false }: { dark?: boolean }) {
  const c = useContent("home");
  return (
    <section className={`py-14 md:py-20 ${dark ? "bg-ink text-ink-foreground" : ""}`}>
      <div className="mx-auto max-w-7xl px-4 md:px-6">
        <h2
          {...styledTextProps(c, "processTitle")}
          className="text-3xl font-extrabold uppercase md:text-4xl"
        >
          {c.processTitle}
        </h2>
        <p
          {...styledTextProps(c, "processSubtitle")}
          className={`mt-2 max-w-xl text-sm ${dark ? "text-ink-muted" : "text-muted-foreground"}`}
        >
          {c.processSubtitle}
        </p>
      </div>
      <div className="mt-8">
        <FullRail
          inset
          dark={dark}
          label={c.processTitle}
          items={c.process.map((s, n) => (on: boolean) => (
            <article
              className={`mx-1 grid items-center gap-6 rounded-2xl border-2 border-dashed p-6 md:grid-cols-[1fr_1.2fr] md:p-10 ${dark ? "border-ink-line bg-ink-soft text-ink-foreground" : "border-foreground/30 bg-card"}`}
            >
              <svg
                viewBox="0 0 200 140"
                data-on={on}
                className={`doodle h-44 w-full fill-none md:h-60 ${dark ? "stroke-ink-foreground" : "stroke-foreground"}`}
                strokeWidth={2.5}
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                {DOODLES[n % DOODLES.length]}
              </svg>
              <div>
                <span className="font-display text-sm font-bold text-primary">
                  {String(n + 1).padStart(2, "0")}
                </span>
                <p
                  className="mt-1 font-display text-2xl font-semibold md:text-3xl"
                  style={{ fontStyle: "italic" }}
                >
                  {s.name}
                </p>
                <p className={`mt-2 ${dark ? "text-ink-muted" : "text-muted-foreground"}`}>
                  {s.text}
                </p>
                {s.scale && (
                  <p className="mt-4 inline-block -rotate-1 border-b-2 border-primary pb-0.5 text-sm">
                    {s.scale}
                  </p>
                )}
              </div>
            </article>
          ))}
        />
      </div>
    </section>
  );
}

/** One full-width photo per world: all Space products, then all Culture products. */
export function WorldShowcase({
  title,
  subtitle,
  space,
  culture,
  spaceLabel = "space",
  cultureLabel = "culture",
  dark = false,
  titleStyle,
  subtitleStyle,
}: {
  title: string;
  subtitle?: string;
  space: string;
  culture: string;
  spaceLabel?: string;
  cultureLabel?: string;
  dark?: boolean;
  titleStyle?: CSSProperties | undefined;
  subtitleStyle?: CSSProperties | undefined;
}) {
  const slide = (src: string, w: World, tag: string) => () => (
    <div className="relative">
      <img
        src={img(src)}
        alt={`All ${tag} products`}
        loading="lazy"
        className="h-[60svh] min-h-[340px] w-full object-cover"
      />
      <span
        className={`absolute left-6 top-6 rounded-full px-3 py-1 text-[11px] font-bold uppercase tracking-widest md:left-12 ${w === "culture" ? "bg-pop-orange text-foreground" : "bg-background text-foreground"}`}
      >
        {tag}
      </span>
    </div>
  );
  return (
    <section className={`py-14 md:py-20 ${dark ? "bg-ink text-ink-foreground" : ""}`}>
      <div className="mx-auto max-w-7xl px-4 md:px-6">
        <h2 style={titleStyle} className="max-w-xl text-left text-3xl font-bold md:text-4xl">
          {title}
        </h2>
        {subtitle && (
          <p
            style={subtitleStyle}
            className={`mt-2 max-w-xl text-left text-sm ${dark ? "text-ink-muted" : "text-muted-foreground"}`}
          >
            {subtitle}
          </p>
        )}
      </div>
      <div className="mt-8">
        <FullRail
          dark={dark}
          label={title}
          items={[slide(space, "space", spaceLabel), slide(culture, "culture", cultureLabel)]}
        />
      </div>
    </section>
  );
}

export function ProductRail({
  products,
  tag,
  start,
}: {
  products: { slug: string; name: string; note: string; price: number; image: string }[];
  tag?: string;
  start?: number;
}) {
  return (
    <CenterRail
      className="-mx-4 mt-6 md:-mx-6 md:mt-10"
      itemClass="w-[70%] md:w-[40%] lg:w-[32%]"
      edgeClass="w-[15%] md:w-[30%] lg:w-[34%]"
      {...(start !== undefined ? { start } : {})}
    >
      {products.map((p) => (
        <div key={p.slug} className="relative">
          {tag && (
            <span className="absolute left-3 top-3 z-10 -rotate-3 rounded-md bg-pop-orange px-2.5 py-1 text-[11px] font-extrabold uppercase text-foreground">
              {tag}
            </span>
          )}
          <ProductCard slug={p.slug} name={p.name} note={p.note} price={p.price} image={p.image} />
        </div>
      ))}
    </CenterRail>
  );
}
