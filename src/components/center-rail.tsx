import { Children, useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";

function normalizeRailIdx(idx: number, count: number, loopable: boolean) {
  if (!loopable) return 0;
  const mod = ((idx % count) + count) % count;
  return count + mod;
}

/** Infinite bidirectional swipe rail that centres one item with softer neighbours on both sides. */
export function CenterRail({
  children,
  itemClass = "w-[70%]",
  edgeClass = "w-[15%]",
  start,
  dark = false,
  className = "",
}: {
  children: ReactNode;
  itemClass?: string;
  edgeClass?: string;
  start?: number;
  dark?: boolean;
  className?: string;
}) {
  const items = Children.toArray(children);
  const count = items.length;
  const loopable = count > 1;
  const rendered = loopable ? [...items, ...items, ...items] : items;

  const ref = useRef<HTMLDivElement>(null);
  const firstLogical = Math.min(start ?? Math.floor((count - 1) / 2), Math.max(count - 1, 0));
  const initialRaw = loopable ? count + firstLogical : firstLogical;

  const [raw, setRaw] = useState(initialRaw);
  const rawRef = useRef(initialRaw);
  const suppressScrollUntil = useRef(0);
  const settleTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const dragging = useRef(false);
  const drag = useRef<{ x: number; left: number; moved: boolean } | null>(null);

  const jumpRaw = (idx: number) => {
    const el = ref.current;
    const child = el?.querySelectorAll<HTMLElement>("[data-rail-item]")[idx];
    if (!el || !child) return;
    const left = Math.max(0, child.offsetLeft - (el.clientWidth - child.offsetWidth) / 2);
    rawRef.current = idx;
    setRaw(idx);
    suppressScrollUntil.current = Date.now() + 180;
    const prevSnap = el.style.scrollSnapType;
    el.style.scrollSnapType = "none";
    el.scrollLeft = left;
    requestAnimationFrame(() => {
      if (ref.current) ref.current.style.scrollSnapType = prevSnap;
    });
  };

  const scheduleRecenter = (delay = 160) => {
    clearTimeout(settleTimer.current);
    if (!loopable) return;
    settleTimer.current = setTimeout(() => {
      if (dragging.current) return;
      const cur = rawRef.current;
      if (cur < count || cur >= count * 2) {
        jumpRaw(normalizeRailIdx(cur, count, loopable));
      }
    }, delay);
  };

  const goRaw = (targetIdx: number, smooth = true) => {
    const el = ref.current;
    if (!el || !count) return;
    if (!loopable) {
      jumpRaw(0);
      return;
    }
    const clamped = Math.max(0, Math.min(rendered.length - 1, targetIdx));
    const child = el.querySelectorAll<HTMLElement>("[data-rail-item]")[clamped];
    if (!child) return;

    if (!smooth) {
      jumpRaw(clamped);
      return;
    }
    const left = Math.max(0, child.offsetLeft - (el.clientWidth - child.offsetWidth) / 2);
    rawRef.current = clamped;
    setRaw(clamped);
    el.scrollTo({ left, behavior: "smooth" });
    scheduleRecenter(420);
  };

  useEffect(() => {
    const startIdx = loopable ? count + firstLogical : firstLogical;
    jumpRaw(startIdx);
    const raf = requestAnimationFrame(() => jumpRaw(startIdx));
    const timer = setTimeout(() => jumpRaw(startIdx), 120);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(timer);
    };
  }, [count, firstLogical, loopable]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let lastWidth = el.clientWidth;
    const observer = new ResizeObserver(() => {
      if (Math.abs(el.clientWidth - lastWidth) < 2) return;
      lastWidth = el.clientWidth;
      jumpRaw(normalizeRailIdx(rawRef.current, count, loopable));
    });
    observer.observe(el);
    return () => {
      observer.disconnect();
      clearTimeout(settleTimer.current);
    };
  }, [count, loopable]);

  const onScroll = () => {
    const el = ref.current;
    if (!el || Date.now() < suppressScrollUntil.current) return;
    const mid = el.scrollLeft + el.clientWidth / 2;
    let best = 0;
    let dist = Infinity;
    el.querySelectorAll<HTMLElement>("[data-rail-item]").forEach((h, n) => {
      const d = Math.abs(h.offsetLeft + h.offsetWidth / 2 - mid);
      if (d < dist) {
        dist = d;
        best = n;
      }
    });
    rawRef.current = best;
    setRaw(best);
    if (loopable && (best < count || best >= count * 2)) {
      scheduleRecenter(160);
    }
  };

  if (!count) return null;
  const activeLogical = loopable ? ((raw % count) + count) % count : 0;
  const hoverArrow = dark
    ? "border-ink-foreground/25 bg-ink/80 text-ink-foreground hover:bg-ink"
    : "border-border/70 bg-background/90 text-foreground hover:bg-background";

  return (
    <div className={className}>
      <div className="group/rail relative">
        <div
          ref={ref}
          onScroll={onScroll}
          onPointerDown={(e) => {
            if (e.pointerType === "mouse") {
              dragging.current = true;
              clearTimeout(settleTimer.current);
              drag.current = { x: e.clientX, left: e.currentTarget.scrollLeft, moved: false };
            }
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
            dragging.current = false;
            e.currentTarget.style.scrollSnapType = "";
            scheduleRecenter(180);
          }}
          onPointerLeave={(e) => {
            dragging.current = false;
            drag.current = null;
            e.currentTarget.style.scrollSnapType = "";
            scheduleRecenter(180);
          }}
          onClickCapture={(e) => {
            if (drag.current?.moved) {
              e.preventDefault();
              e.stopPropagation();
            }
            drag.current = null;
          }}
          onDragStart={(e) => e.preventDefault()}
          className="relative flex snap-x snap-mandatory gap-3 overflow-x-auto py-3 [scrollbar-width:none] md:cursor-grab md:active:cursor-grabbing"
        >
          <div aria-hidden className={`${edgeClass} -mr-3 shrink-0`} />
          {rendered.map((it, n) => {
            const isCenter = n === raw;
            return (
              <div
                key={n}
                data-rail-item
                data-active={isCenter}
                className={`${itemClass} shrink-0 snap-center transition-all duration-500 motion-reduce:transition-none ${isCenter ? "scale-100" : "scale-[0.88] opacity-60 blur-[1.5px]"}`}
              >
                {it}
              </div>
            );
          })}
          <div aria-hidden className={`${edgeClass} -ml-3 shrink-0`} />
        </div>

        {loopable && (
          <>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Previous"
              title="Previous"
              onClick={() => goRaw(rawRef.current - 1, true)}
              className={`pointer-events-none absolute left-3 top-1/2 z-20 hidden h-10 w-10 -translate-y-1/2 rounded-full border opacity-0 shadow-lg backdrop-blur-sm transition-opacity duration-200 group-hover/rail:pointer-events-auto group-hover/rail:opacity-100 focus-visible:pointer-events-auto focus-visible:opacity-100 md:inline-flex ${hoverArrow}`}
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Next"
              title="Next"
              onClick={() => goRaw(rawRef.current + 1, true)}
              className={`pointer-events-none absolute right-3 top-1/2 z-20 hidden h-10 w-10 -translate-y-1/2 rounded-full border opacity-0 shadow-lg backdrop-blur-sm transition-opacity duration-200 group-hover/rail:pointer-events-auto group-hover/rail:opacity-100 focus-visible:pointer-events-auto focus-visible:opacity-100 md:inline-flex ${hoverArrow}`}
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </>
        )}
      </div>

      {loopable && (
        <div className="mt-4 flex items-center justify-center">
          <div className="flex gap-1.5">
            {items.map((_, d) => (
              <Button
                type="button"
                variant="ghost"
                key={d}
                aria-label={`Go to item ${d + 1}`}
                aria-pressed={d === activeLogical}
                onClick={() => goRaw(count + d, true)}
                className="h-8 w-6 p-0"
              >
                <span
                  className={`h-1.5 rounded-full transition-all ${d === activeLogical ? "w-6 bg-primary" : `w-1.5 ${dark ? "bg-ink-line" : "bg-border"}`}`}
                />
              </Button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
