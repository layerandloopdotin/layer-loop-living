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
import { prefersReducedMotion, Reveal, useWorldTransition } from "@/components/motion";

/** Small SPACE | CULTURE pill with a smooth sliding capsule indicator. Highlights only on Space/Culture routes; tours with a cursor elsewhere. */
export function WorldSwitch({ compact = false }: { compact?: boolean }) {
  const world = useActiveWorld();
  const navigate = useNavigate();
  const spaceBtnRef = useRef<HTMLButtonElement>(null);
  const cultureBtnRef = useRef<HTMLButtonElement>(null);
  const [pill, setPill] = useState<{ left: number; width: number } | null>(null);

  useEffect(() => {
    const measure = () => {
      const target =
        world === "space"
          ? spaceBtnRef.current
          : world === "culture"
            ? cultureBtnRef.current
            : null;
      if (!target) {
        setPill(null);
        return;
      }
      setPill({ left: target.offsetLeft, width: target.offsetWidth });
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [world, compact]);

  const pick = (w: World) => {
    setWorld(w);
    navigator.vibrate?.(8);
    navigate({ to: w === "space" ? "/space" : "/culture" });
  };
  const btn = (w: World, label: string, ref: { current: HTMLButtonElement | null }) => {
    const active =
      world === w
        ? w === "culture"
          ? "text-pop-blue-foreground"
          : "text-ink"
        : world === null
          ? w === "culture"
            ? "text-ink-muted animate-world-hint-culture hover:text-ink-foreground"
            : "text-ink-muted animate-world-hint-space hover:text-ink-foreground"
          : "text-ink-muted hover:text-ink-foreground";
    return (
      <button
        ref={ref}
        type="button"
        aria-pressed={world === w}
        onClick={() => pick(w)}
        className={`btn-tactile relative z-10 cursor-pointer rounded-full px-3 py-1 font-display font-semibold uppercase tracking-widest transition-colors duration-300 ${compact ? "text-[10px]" : "text-[11px]"} ${active}`}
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
      {/* Smooth sliding capsule pill */}
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute inset-y-0.5 left-0 rounded-full transition-[transform,width,background-color,opacity] duration-300 ease-[cubic-bezier(0.2,0.9,0.25,1)] ${
          world === "culture" ? "bg-pop-blue" : "bg-ink-foreground"
        }`}
        style={{
          width: pill ? `${pill.width}px` : "0px",
          transform: pill ? `translate3d(${pill.left}px, 0, 0)` : "translate3d(2px, 0, 0)",
          opacity: pill ? 1 : 0,
        }}
      />
      {btn("space", "Space", spaceBtnRef)}
      {btn("culture", "Culture", cultureBtnRef)}
      {world === null && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-[62%] z-20 transition-opacity duration-200 group-hover:opacity-0 motion-reduce:hidden animate-world-cursor"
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

/** The hook slide: cinematic reveal, 3-layer parallax, and drag-to-explore across Space & Culture. */
export function TwoWorlds() {
  const c = useContent("home");
  const { launchWorld } = useWorldTransition();
  const box = useRef<HTMLDivElement>(null);
  const [split, setSplit] = useState(50);
  const [touched, setTouched] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [parallax, setParallax] = useState({ x: 0, y: 0 });
  const targetParallax = useRef({ x: 0, y: 0 });
  const dragActive = useRef(false);
  const rafId = useRef<number | null>(null);
  const startAxis = useRef<{ x: number; y: number; locked: "x" | "y" | null } | null>(null);

  const clampSplit = (v: number) => Math.min(85, Math.max(15, v));

  const updateFromClientX = (clientX: number) => {
    const r = box.current?.getBoundingClientRect();
    if (!r || !r.width) return;
    setSplit(clampSplit(((clientX - r.left) / r.width) * 100));
    setTouched(true);
  };

  // Gentle idle breathing drift before the visitor interacts
  useEffect(() => {
    if (touched || prefersReducedMotion()) return;
    let t = 0;
    const id = window.setInterval(() => {
      t += 0.055;
      setSplit(50 + Math.sin(t) * 7.5);
    }, 50);
    return () => window.clearInterval(id);
  }, [touched]);

  // Smooth rAF cursor parallax on fine-pointer desktop/laptop screens
  useEffect(() => {
    if (prefersReducedMotion()) return;
    const isFine = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    if (!isFine) return;

    let curX = 0;
    let curY = 0;
    const tick = () => {
      curX += (targetParallax.current.x - curX) * 0.08;
      curY += (targetParallax.current.y - curY) * 0.08;
      if (Math.abs(curX - targetParallax.current.x) > 0.002 || Math.abs(curY - targetParallax.current.y) > 0.002) {
        setParallax({ x: curX, y: curY });
      }
      rafId.current = requestAnimationFrame(tick);
    };
    rafId.current = requestAnimationFrame(tick);
    return () => {
      if (rafId.current !== null) cancelAnimationFrame(rafId.current);
    };
  }, []);

  const enter = (w: World) => {
    const imgSrc = w === "space" ? img(c.spaceImage) : img(c.cultureImage);
    const alt = w === "space" ? c.spaceLabel : c.cultureLabel;
    launchWorld(w, imgSrc, alt, box.current);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("button, a")) return;
    startAxis.current = { x: e.clientX, y: e.clientY, locked: e.pointerType === "mouse" ? "x" : null };
    if (e.pointerType === "mouse") {
      dragActive.current = true;
      setDragging(true);
      updateFromClientX(e.clientX);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = box.current?.getBoundingClientRect();
    if (r && r.width && r.height) {
      targetParallax.current = {
        x: ((e.clientX - r.left) / r.width - 0.5) * 2,
        y: ((e.clientY - r.top) / r.height - 0.5) * 2,
      };
    }

    if (e.pointerType === "mouse") {
      updateFromClientX(e.clientX);
      return;
    }

    const sa = startAxis.current;
    if (!sa) return;
    if (sa.locked === null) {
      const dx = Math.abs(e.clientX - sa.x);
      const dy = Math.abs(e.clientY - sa.y);
      if (dx < 6 && dy < 6) return;
      sa.locked = dx > dy * 1.1 ? "x" : "y";
      if (sa.locked === "x") {
        dragActive.current = true;
        setDragging(true);
      }
    }
    if (sa.locked === "x") {
      updateFromClientX(e.clientX);
    }
  };

  const handlePointerEnd = () => {
    startAxis.current = null;
    if (!dragActive.current) return;
    dragActive.current = false;
    setDragging(false);
  };

  const side = split < 50 ? "culture" : "space";
  // Normalized drag progress (-1 = Space dominant, +1 = Culture dominant)
  const dragNorm = (50 - split) / 35;
  const bgX = dragNorm * -8 + parallax.x * -5;
  const bgY = parallax.y * -4;
  const spaceImgX = dragNorm * -14 + parallax.x * -9;
  const cultureImgX = dragNorm * 14 + parallax.x * 9;
  const fgX = dragNorm * -4 + parallax.x * 5;
  const fgY = parallax.y * 4;
  // Zero lag on split divider & clip-path once user interacts (instant 1:1 cursor/finger tracking)
  const settleTransition = touched ? "none" : "left 140ms linear, clip-path 140ms linear";
  const layerTransition = touched ? "transform 180ms ease-out" : "transform 520ms cubic-bezier(0.2, 0.9, 0.25, 1)";
  const spaceStrength = Math.min(1, Math.max(0.55, (split - 15) / 50));
  const cultureStrength = Math.min(1, Math.max(0.55, (85 - split) / 50));

  return (
    <div
      ref={box}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      onPointerLeave={handlePointerEnd}
      className="relative h-full w-full touch-pan-y select-none overflow-hidden bg-ink md:cursor-ew-resize"
      data-testid="two-worlds"
    >
      {/* Layer 1: Background ambient environment wash */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-6 will-change-transform"
        style={{
          transform: `translate3d(${bgX}px, ${bgY}px, 0)`,
          transition: layerTransition,
          background:
            side === "culture"
              ? "radial-gradient(circle at 72% 45%, oklch(0.52 0.24 264 / 0.26), transparent 62%)"
              : "radial-gradient(circle at 28% 45%, oklch(0.85 0.055 70 / 0.16), transparent 62%)",
        }}
      />

      {/* Layer 2: Space environment photography */}
      <div
        className="cover-reveal-img absolute inset-0 overflow-hidden"
        style={{
          transform: `translate3d(${spaceImgX}px, ${bgY * 0.7}px, 0) scale(1.045)`,
          transition: layerTransition,
        }}
      >
        <img
          src={img(c.spaceImage)}
          alt={c.spaceLabel}
          draggable={false}
          className="h-full w-full object-cover"
        />
      </div>

      {/* Layer 2: Culture environment photography clipped continuously by drag position */}
      <div
        className="cover-reveal-img absolute inset-0 overflow-hidden"
        style={{
          clipPath: `inset(0 0 0 ${split}%)`,
          transition: settleTransition,
        }}
      >
        <div
          className="absolute inset-0"
          style={{
            transform: `translate3d(${cultureImgX}px, ${bgY * 0.7}px, 0) scale(1.045)`,
            transition: layerTransition,
          }}
        >
          <img
            src={img(c.cultureImage)}
            alt={c.cultureLabel}
            draggable={false}
            className="h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-pop-blue/15 mix-blend-multiply" />
        </div>
      </div>

      {/* Gentle entrance light sweep across the environment */}
      <div
        aria-hidden="true"
        className="cover-light-sweep pointer-events-none absolute inset-y-0 w-[45%]"
      />

      {/* Layer 3: Foreground headline, subtitle & disappearing drag cue */}
      <div
        className="pointer-events-none absolute inset-x-0 top-0 bg-gradient-to-b from-ink/80 to-transparent px-6 pb-16 pt-8 text-center text-ink-foreground md:pt-12"
        style={{
          transform: `translate3d(${fgX}px, ${fgY}px, 0)`,
          transition: layerTransition,
        }}
      >
        <h1
          {...styledTextProps(c, "worldsTitle")}
          className="cover-reveal-title whitespace-pre-line font-display text-3xl font-extrabold uppercase leading-[1.05] md:text-6xl"
        >
          {c.worldsTitle}
        </h1>
        <p
          {...styledTextProps(c, "worldsHint")}
          className="cover-reveal-hint mt-3 text-xs uppercase tracking-[0.3em] text-ink-foreground/80"
        >
          {c.worldsHint}
        </p>
        <div
          aria-hidden={touched}
          className={`mt-4 flex justify-center transition-all duration-300 ease-out ${
            touched ? "pointer-events-none -translate-y-1 opacity-0" : "translate-y-0 opacity-100"
          }`}
        >
          <span
            {...styledTextProps(c, "dragHint")}
            className="cover-reveal-hint inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-ink-foreground/30 bg-ink/75 px-3.5 py-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-ink-foreground shadow-md backdrop-blur"
          >
            <ChevronLeft className={`h-3 w-3 text-primary ${!touched ? "cover-cue-l" : ""}`} />
            <MousePointerClick className="h-3 w-3 text-primary" />
            <span>{c.dragHint || "Drag or tap"}</span>
            <ChevronRight className={`h-3 w-3 text-primary ${!touched ? "cover-cue-r" : ""}`} />
          </span>
        </div>
      </div>

      {/* Layer 3: World entry actions reflecting live drag dominance */}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          enter("space");
        }}
        style={{
          opacity: spaceStrength,
          transform: `translate3d(${fgX * 0.6}px, ${fgY * 0.6}px, 0) scale(${side === "space" ? 1.04 : 0.98})`,
          transition: "transform 280ms cubic-bezier(0.2, 0.9, 0.25, 1), opacity 280ms ease, border-color 220ms ease",
        }}
        className="btn-tactile group absolute bottom-6 left-4 cursor-pointer rounded-2xl border border-ink-foreground/20 bg-ink/80 px-4 py-3 text-left text-ink-foreground backdrop-blur hover:border-ink-foreground md:bottom-10 md:left-10 md:px-6 md:py-4"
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
          {c.spaceButton || "Enter Space"}{" "}
          <ArrowRight className="h-3 w-3 transition-transform duration-200 group-hover:translate-x-0.5" />
        </span>
      </button>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          enter("culture");
        }}
        style={{
          opacity: cultureStrength,
          transform: `translate3d(${fgX * 0.6}px, ${fgY * 0.6}px, 0) scale(${side === "culture" ? 1.04 : 0.98}) rotate(${side === "culture" ? "-1.5deg" : "0deg"})`,
          transition: "transform 300ms cubic-bezier(0.2, 0.9, 0.25, 1), opacity 280ms ease",
        }}
        className="btn-tactile group absolute bottom-6 right-4 cursor-pointer rounded-2xl bg-pop-blue px-4 py-3 text-right text-pop-blue-foreground shadow-lg md:bottom-10 md:right-10 md:px-6 md:py-4"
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
          {c.cultureButton || "Enter Culture"}{" "}
          <ArrowRight className="h-3 w-3 transition-transform duration-200 group-hover:translate-x-0.5" />
        </span>
      </button>
    </div>
  );
}

/** Full-width GPU-composited carousel where any short or long swipe/drag/wheel moves strictly one slide smoothly. */
export function FullRail({
  items,
  label,
  dark = false,
  inset = false,
  onIndexChange,
  onReady,
}: {
  items: ((on: boolean) => ReactNode)[];
  label: string;
  dark?: boolean;
  inset?: boolean;
  onIndexChange?: (index: number) => void;
  onReady?: (goTo: (logicalIndex: number) => void) => void;
}) {
  const count = items.length;
  const loopable = count > 1;
  const slots = loopable ? [items[count - 1]!, ...items, items[0]!] : items;

  const viewportRef = useRef<HTMLDivElement>(null);
  const [slot, setSlot] = useState(loopable ? 1 : 0);
  const [dragOffset, setDragOffset] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [animate, setAnimate] = useState(true);

  const slotRef = useRef(loopable ? 1 : 0);
  const normalizeTimer = useRef<number | null>(null);
  const wheelCooldown = useRef(0);
  const suppressClick = useRef(false);
  const reduced = useRef(false);

  useEffect(() => {
    reduced.current = prefersReducedMotion();
  }, []);

  const clearNormalize = () => {
    if (normalizeTimer.current !== null) {
      window.clearTimeout(normalizeTimer.current);
      normalizeTimer.current = null;
    }
  };

  const instantJump = (target: number) => {
    clearNormalize();
    setAnimate(false);
    setDragOffset(0);
    slotRef.current = target;
    setSlot(target);
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        setAnimate(true);
      });
    });
  };

  const normalizeIfClone = (cur: number) => {
    if (!loopable) return;
    if (cur === 0) instantJump(count);
    else if (cur >= count + 1) instantJump(1);
  };

  const goSlot = (target: number, smooth = true) => {
    if (!count) return;
    if (!loopable) {
      instantJump(0);
      return;
    }
    clearNormalize();
    const clamped = Math.max(0, Math.min(slots.length - 1, target));
    if (!smooth || reduced.current) {
      instantJump(clamped);
      return;
    }
    setAnimate(true);
    setDragOffset(0);
    slotRef.current = clamped;
    setSlot(clamped);
    if (clamped === 0 || clamped === slots.length - 1) {
      normalizeTimer.current = window.setTimeout(() => {
        normalizeIfClone(slotRef.current);
      }, 600);
    }
  };

  const goSlotRef = useRef(goSlot);
  goSlotRef.current = goSlot;

  const step = (dir: 1 | -1) => {
    if (!loopable) return;
    const cur = slotRef.current;
    // If mid-wrap on a clone, snap cleanly first then step so rapid clicks always feel crisp
    if (cur === 0) {
      instantJump(count);
      requestAnimationFrame(() => goSlotRef.current(count + dir, true));
      return;
    }
    if (cur >= count + 1) {
      instantJump(1);
      requestAnimationFrame(() => goSlotRef.current(1 + dir, true));
      return;
    }
    goSlotRef.current(cur + dir, true);
  };

  const stepRef = useRef(step);
  stepRef.current = step;

  useEffect(() => {
    if (!loopable) return;
    instantJump(1);
    return clearNormalize;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [count, loopable]);

  // Unified touch & mouse drag gesture controller with low threshold (18px) and strict 1-slide clamping
  useEffect(() => {
    const el = viewportRef.current;
    if (!el || !loopable) return;

    let active = false;
    let pointerType: "mouse" | "touch" = "touch";
    let startX = 0;
    let startY = 0;
    let lastX = 0;
    let lastTime = 0;
    let velocity = 0;
    let axis: "x" | "y" | null = null;
    let baseSlot = slotRef.current;

    const begin = (x: number, y: number, type: "mouse" | "touch") => {
      clearNormalize();
      if (slotRef.current === 0) {
        slotRef.current = count;
        setAnimate(false);
        setSlot(count);
      } else if (slotRef.current >= count + 1) {
        slotRef.current = 1;
        setAnimate(false);
        setSlot(1);
      }
      active = true;
      pointerType = type;
      startX = x;
      startY = y;
      lastX = x;
      lastTime = performance.now();
      velocity = 0;
      axis = type === "mouse" ? "x" : null;
      baseSlot = slotRef.current;
      suppressClick.current = false;
      if (type === "mouse") {
        setIsDragging(true);
        setAnimate(false);
      }
    };

    const move = (x: number, y: number, e?: Event) => {
      if (!active) return;
      const dx = x - startX;
      const dy = y - startY;

      if (axis === null) {
        if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
        axis = Math.abs(dx) > Math.abs(dy) * 1.1 ? "x" : "y";
        if (axis === "x") {
          setIsDragging(true);
          setAnimate(false);
        } else {
          active = false;
          return;
        }
      }

      if (axis !== "x") return;
      e?.preventDefault?.();

      const now = performance.now();
      const dt = Math.max(1, now - lastTime);
      velocity = (x - lastX) / dt;
      lastX = x;
      lastTime = now;

      if (Math.abs(dx) > 6) suppressClick.current = true;
      const w = el.clientWidth || 1;
      const clampedDx = Math.max(-w * 0.92, Math.min(w * 0.92, dx));
      setDragOffset(clampedDx);
    };

    const end = () => {
      if (!active) return;
      active = false;
      const dx = lastX - startX;
      const wasHorizontal = axis === "x";
      axis = null;
      setIsDragging(false);
      setAnimate(true);
      setDragOffset(0);

      if (!wasHorizontal) return;

      // Any deliberate short or long swipe (>= 18px) or quick flick lands smoothly on the adjacent slide
      const shouldAdvance = Math.abs(dx) >= 18 || Math.abs(velocity) >= 0.22;
      if (shouldAdvance) {
        const dir = dx < 0 || (Math.abs(dx) < 18 && velocity < 0) ? 1 : -1;
        goSlotRef.current(baseSlot + dir, true);
      } else {
        goSlotRef.current(baseSlot, true);
      }
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      const t = e.touches[0]!;
      begin(t.clientX, t.clientY, "touch");
    };
    const onTouchMove = (e: TouchEvent) => {
      if (!active || pointerType !== "touch" || e.touches.length !== 1) return;
      const t = e.touches[0]!;
      move(t.clientX, t.clientY, e);
    };
    const onTouchEnd = () => {
      if (pointerType === "touch") end();
    };

    const onMouseDown = (e: MouseEvent) => {
      if (e.button !== 0 || (e.target as HTMLElement).closest("button, a")) return;
      begin(e.clientX, e.clientY, "mouse");
    };
    const onMouseMove = (e: MouseEvent) => {
      if (!active || pointerType !== "mouse") return;
      move(e.clientX, e.clientY);
    };
    const onMouseUp = () => {
      if (pointerType === "mouse") end();
    };

    // Debounced horizontal trackpad/wheel support: 1 clean slide per swipe gesture
    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY) || Math.abs(e.deltaX) < 12) return;
      const now = performance.now();
      if (now < wheelCooldown.current) {
        e.preventDefault();
        return;
      }
      e.preventDefault();
      wheelCooldown.current = now + 620;
      stepRef.current(e.deltaX > 0 ? 1 : -1);
    };

    el.addEventListener("touchstart", onTouchStart, { passive: true });
    el.addEventListener("touchmove", onTouchMove, { passive: false });
    el.addEventListener("touchend", onTouchEnd, { passive: true });
    el.addEventListener("touchcancel", onTouchEnd, { passive: true });
    el.addEventListener("mousedown", onMouseDown);
    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
    el.addEventListener("wheel", onWheel, { passive: false });

    return () => {
      el.removeEventListener("touchstart", onTouchStart);
      el.removeEventListener("touchmove", onTouchMove);
      el.removeEventListener("touchend", onTouchEnd);
      el.removeEventListener("touchcancel", onTouchEnd);
      el.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
      el.removeEventListener("wheel", onWheel);
    };
  }, [count, loopable]);

  const logicalIndex = loopable
    ? slot === 0
      ? count - 1
      : slot >= count + 1
        ? 0
        : slot - 1
    : 0;

  useEffect(() => {
    onIndexChange?.(logicalIndex);
  }, [logicalIndex, onIndexChange]);

  useEffect(() => {
    if (!onReady) return;
    onReady((targetLogical: number) => {
      goSlotRef.current(loopable ? targetLogical + 1 : 0, true);
    });
  }, [onReady, loopable]);

  const hoverArrow = dark
    ? "border-ink-foreground/25 bg-ink/80 text-ink-foreground hover:bg-ink"
    : "border-border/70 bg-background/90 text-foreground hover:bg-background";

  const trackTransition =
    isDragging || !animate || reduced.current
      ? "none"
      : "transform 560ms cubic-bezier(0.22, 1, 0.36, 1)";

  return (
    <div className={`relative ${inset ? "mx-auto max-w-7xl px-4 md:px-6" : ""}`} aria-label={label}>
      <div className="group/rail relative">
        <div
          ref={viewportRef}
          onClickCapture={(e) => {
            if (suppressClick.current) {
              e.preventDefault();
              e.stopPropagation();
              suppressClick.current = false;
            }
          }}
          onDragStart={(e) => e.preventDefault()}
          className="overflow-hidden select-none touch-pan-y md:cursor-grab md:active:cursor-grabbing"
        >
          <div
            onTransitionEnd={(e) => {
              if (e.target !== e.currentTarget || e.propertyName !== "transform") return;
              clearNormalize();
              normalizeIfClone(slotRef.current);
            }}
            className="flex will-change-transform"
            style={{
              transform: `translate3d(calc(-${slot * 100}% + ${dragOffset}px), 0, 0)`,
              transition: trackTransition,
            }}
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
                <div key={s} className="w-full shrink-0">
                  {r(itemLogical === logicalIndex)}
                </div>
              );
            })}
          </div>
        </div>
        {loopable && (
          <>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Previous"
              title="Previous"
              onClick={() => step(-1)}
              className={`pointer-events-none absolute left-3 top-1/2 z-20 hidden h-10 w-10 -translate-y-1/2 rounded-full border opacity-0 shadow-lg backdrop-blur-sm transition-opacity duration-200 group-hover/rail:pointer-events-auto group-hover/rail:opacity-100 focus-visible:pointer-events-auto focus-visible:opacity-100 md:inline-flex ${hoverArrow}`}
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Next"
              title="Next"
              onClick={() => step(1)}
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

/** Two panels: Space on the left, Culture on the right — with mask reveal, hover emphasis, and full-viewport expansion bridge. */
export function WorldPanels({ dark = false }: { dark?: boolean }) {
  const c = useContent("home");
  const { launchWorld } = useWorldTransition();
  const [hovered, setHovered] = useState<World | null>(null);
  const spaceRef = useRef<HTMLAnchorElement>(null);
  const cultureRef = useRef<HTMLAnchorElement>(null);

  const panel = (
    w: World,
    label: string,
    line: string,
    image: string,
    labelKey: string,
    lineKey: string,
    ref: { current: HTMLAnchorElement | null },
    delay: number,
  ) => {
    const isActive = hovered === w;
    const isDimmed = hovered !== null && hovered !== w;
    return (
      <Reveal variant="mask" delay={delay}>
        <Link
          ref={ref}
          to={w === "space" ? "/space" : "/culture"}
          onClick={(e) => {
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
              setWorld(w);
              return;
            }
            e.preventDefault();
            launchWorld(w, img(image), label, ref.current);
          }}
          onPointerEnter={(e) => {
            if (e.pointerType === "mouse") setHovered(w);
          }}
          onPointerLeave={(e) => {
            if (e.pointerType === "mouse") setHovered(null);
          }}
          className={`btn-tactile group relative block overflow-hidden rounded-2xl border transition-all duration-300 ${
            isActive
              ? w === "culture"
                ? "border-pop-blue/70 shadow-[0_26px_60px_-28px_oklch(0.52_0.24_264_/_0.65)]"
                : "border-ink-foreground/45 shadow-[0_26px_60px_-28px_rgb(0_0_0_/_0.75)]"
              : "border-ink-line/40"
          } ${isDimmed ? "md:opacity-75 md:scale-[0.99]" : "opacity-100"}`}
        >
          <img
            src={img(image)}
            alt={label}
            loading="lazy"
            className="aspect-[16/10] max-h-[54svh] w-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.04]"
          />
          <div
            className={`absolute inset-0 transition-opacity duration-300 ${w === "culture" ? "bg-gradient-to-t from-pop-blue/80 to-transparent" : "bg-gradient-to-t from-ink/85 to-transparent"}`}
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
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-transform duration-300 group-hover:scale-105 ${w === "culture" ? "bg-pop-orange text-foreground" : "bg-ink-foreground text-ink"}`}
            >
              <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5" />
            </span>
          </div>
        </Link>
      </Reveal>
    );
  };
  return (
    <section className={dark ? "bg-ink text-ink-foreground" : ""}>
      <div className="mx-auto max-w-7xl px-4 py-8 md:px-6 md:py-10">
        <Reveal variant="up">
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
        </Reveal>
        <div className="mt-6 grid gap-4 md:grid-cols-2 md:gap-6">
          {panel("space", c.spaceLabel, c.spaceLine, c.spaceImage, "spaceLabel", "spaceLine", spaceRef, 80)}
          {panel(
            "culture",
            c.cultureLabel,
            c.cultureLine,
            c.cultureImage,
            "cultureLabel",
            "cultureLine",
            cultureRef,
            180,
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
        <Reveal variant="up">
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
        </Reveal>
      </div>
      <Reveal variant="mask" delay={90} className="mt-8">
        <FullRail
          dark
          label={c.projectsTitle}
          items={c.projects.map((p) => () => (
            <div className="project-card-frame relative overflow-hidden">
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
      </Reveal>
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
        <Reveal variant="scale">
          <Link
            to="/custom"
            className="btn-tactile group relative block overflow-hidden rounded-2xl border border-ink-line bg-ink-soft transition-shadow duration-300 hover:shadow-[0_28px_60px_-32px_rgb(0_0_0_/_0.75)]"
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
                  className="mt-7 inline-flex items-center gap-2 rounded-full bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground transition-transform duration-200 group-hover:translate-x-0.5"
                >
                  {c.customButton || "Open Custom"}{" "}
                  <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5" />
                </span>
              </div>
            </div>
          </Link>
        </Reveal>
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

/** Six making steps as hand-drawn cards with progressive step indicator synced to the active card. Used on home and About. */
export function DesignProcess({ dark = false }: { dark?: boolean }) {
  const c = useContent("home");
  const [activeStep, setActiveStep] = useState(0);
  const goToRef = useRef<((index: number) => void) | null>(null);
  const handleReady = useRef((fn: (index: number) => void) => {
    goToRef.current = fn;
  }).current;
  const total = c.process.length;
  const progressPct = total > 1 ? (activeStep / (total - 1)) * 100 : 100;

  return (
    <section className={`py-14 md:py-20 ${dark ? "bg-ink text-ink-foreground" : ""}`}>
      <div className="mx-auto max-w-7xl px-4 md:px-6">
        <Reveal variant="up">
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
        </Reveal>

        {/* Progressive 6-step activation rail synced with the slider */}
        {total > 1 && (
          <Reveal variant="fade" delay={120} className="mt-6">
            <div className="relative flex items-center justify-between gap-2 overflow-x-auto pb-2 [scrollbar-width:none]">
              <div
                aria-hidden="true"
                className={`pointer-events-none absolute inset-x-0 top-[9px] h-[1px] ${dark ? "bg-ink-line" : "bg-border"}`}
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute left-0 top-[9px] h-[1.5px] bg-primary transition-all duration-300 ease-out"
                style={{ width: `${progressPct}%` }}
              />
              {c.process.map((step, idx) => {
                const isDone = idx < activeStep;
                const isCurrent = idx === activeStep;
                return (
                  <button
                    key={step.name + idx}
                    type="button"
                    aria-current={isCurrent ? "step" : undefined}
                    onClick={() => goToRef.current?.(idx)}
                    className="btn-tactile relative z-10 flex shrink-0 cursor-pointer flex-col items-center gap-2 text-center"
                  >
                    <span
                      className={`h-[18px] w-[18px] rounded-full border-2 transition-all duration-300 ${
                        isCurrent
                          ? "scale-110 border-primary bg-primary shadow-[0_0_0_4px_oklch(0.85_0.055_70_/_0.18)]"
                          : isDone
                            ? "border-primary bg-primary/85"
                            : dark
                              ? "border-ink-line bg-ink"
                              : "border-border bg-background"
                      }`}
                    />
                    <span
                      className={`whitespace-nowrap text-[10px] font-semibold uppercase tracking-widest transition-colors duration-300 md:text-[11px] ${
                        isCurrent
                          ? dark
                            ? "text-ink-foreground"
                            : "text-foreground"
                          : isDone
                            ? "text-primary"
                            : dark
                              ? "text-ink-muted/70"
                              : "text-muted-foreground/70"
                      }`}
                    >
                      {step.name}
                    </span>
                  </button>
                );
              })}
            </div>
          </Reveal>
        )}
      </div>
      <Reveal variant="scale" delay={80} className="mt-6">
        <FullRail
          inset
          dark={dark}
          label={c.processTitle}
          onIndexChange={setActiveStep}
          onReady={handleReady}
          items={c.process.map((s, n) => (on: boolean) => (
            <article
              className={`mx-1 grid items-center gap-6 rounded-2xl border-2 border-dashed p-6 transition-colors duration-300 md:grid-cols-[1fr_1.2fr] md:p-10 ${dark ? "border-ink-line bg-ink-soft text-ink-foreground" : "border-foreground/30 bg-card"}`}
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
              <div
                className={`transition-all duration-300 ${on ? "translate-y-0 opacity-100" : "translate-y-2 opacity-70"}`}
              >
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
      </Reveal>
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
    <div
      className={`mx-auto max-w-7xl px-4 md:px-6 ${w === "culture" ? "world-showcase-culture" : "world-showcase-space"}`}
    >
      <div className="world-showcase-window relative overflow-hidden rounded-2xl">
        <img
          src={img(src)}
          alt={`All ${tag} products`}
          loading="lazy"
          width={1600}
          height={768}
          className="aspect-[25/12] w-full rounded-2xl object-cover"
        />
        <span
          className={`absolute left-3 top-3 rounded-full px-3 py-1 text-[10px] font-bold uppercase tracking-widest md:left-6 md:top-6 md:text-[11px] ${w === "culture" ? "bg-pop-orange text-foreground" : "bg-background text-foreground"}`}
        >
          {tag}
        </span>
      </div>
    </div>
  );
  return (
    <section className={`py-14 md:py-20 ${dark ? "bg-ink text-ink-foreground" : ""}`}>
      <div className="mx-auto max-w-7xl px-4 md:px-6">
        <Reveal variant="up">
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
        </Reveal>
      </div>
      <Reveal variant="mask" delay={90} className="mt-8">
        <FullRail
          dark={dark}
          label={title}
          items={[slide(space, "space", spaceLabel), slide(culture, "culture", cultureLabel)]}
        />
      </Reveal>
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
