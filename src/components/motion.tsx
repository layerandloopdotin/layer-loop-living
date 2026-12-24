import { useNavigate } from "@tanstack/react-router";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { World } from "@/lib/catalog";
import { setWorld } from "@/lib/world";

export function prefersReducedMotion() {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function useFinePointer() {
  const [fine, setFine] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(hover: hover) and (pointer: fine)");
    const sync = () => setFine(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);
  return fine;
}

/**
 * Scroll-triggered visibility hook using IntersectionObserver.
 * Keeps elements SSR-safe and triggers each reveal once so sections never flicker.
 */
export function useInViewReveal<T extends HTMLElement = HTMLDivElement>(
  options: { threshold?: number; rootMargin?: string } = {},
) {
  const { threshold = 0.12, rootMargin = "0px 0px -6% 0px" } = options;
  const ref = useRef<T | null>(null);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (prefersReducedMotion() || typeof IntersectionObserver === "undefined") {
      setShown(true);
      return;
    }

    const rect = el.getBoundingClientRect();
    if (rect.top < window.innerHeight * 0.96 && rect.bottom > 0) {
      setShown(true);
      return;
    }

    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setShown(true);
          io.disconnect();
        }
      },
      { threshold, rootMargin },
    );
    io.observe(el);

    const safety = window.setTimeout(() => setShown(true), 1800);
    return () => {
      io.disconnect();
      window.clearTimeout(safety);
    };
  }, [threshold, rootMargin]);

  return { ref, shown };
}

export type RevealVariant = "up" | "mask" | "scale" | "fade";

export function Reveal({
  children,
  variant = "up",
  delay = 0,
  className = "",
}: {
  children: ReactNode;
  variant?: RevealVariant;
  delay?: number;
  className?: string;
}) {
  const { ref, shown } = useInViewReveal<HTMLDivElement>();
  return (
    <div
      ref={ref}
      data-reveal={variant}
      data-shown={shown ? "true" : "false"}
      style={delay ? { transitionDelay: `${delay}ms` } : undefined}
      className={className}
    >
      {children}
    </div>
  );
}

interface BoxRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

interface BridgeState {
  world: World;
  src: string;
  alt: string;
  phase: "from" | "expand" | "fade";
  from: BoxRect;
  target: BoxRect;
  fromRadius: string;
  snapTarget: boolean;
}

/**
 * Computes the destination hero slot below the sticky Layer & Loop navbar before route mount.
 * Uses clientWidth (excludes scrollbar) and matches `h-[70svh] min-h-[460px] max-h-[760px]`.
 */
function estimateHeroRect(): BoxRect {
  const headerEl =
    document.querySelector<HTMLElement>("[data-site-header]") ??
    document.querySelector<HTMLElement>("header");
  let headerBottom = 0;
  if (headerEl) {
    const hRect = headerEl.getBoundingClientRect();
    const isScrolled = headerEl.getAttribute("data-scrolled") === "true";
    // When scrolled down, header padding condenses by 12px on desktop (py-2.5 vs py-4) or 8px on mobile (py-2 vs py-3).
    const expandDelta = isScrolled ? (window.innerWidth >= 768 ? 12 : 8) : 0;
    headerBottom = Math.max(0, Math.round(hRect.height + expandDelta));
  }
  const width = document.documentElement.clientWidth || window.innerWidth;
  const height = Math.round(Math.min(760, Math.max(460, window.innerHeight * 0.7)));
  return { top: headerBottom, left: 0, width, height };
}

interface WorldTransitionValue {
  activeWorldTransition: World | null;
  arrivingWorld: World | null;
  launchWorld: (world: World, src: string, alt: string, sourceEl: HTMLElement | null) => void;
  clearArrival: (world: World) => void;
}

const WorldTransitionContext = createContext<WorldTransitionValue>({
  activeWorldTransition: null,
  arrivingWorld: null,
  launchWorld: () => {},
  clearArrival: () => {},
});

export function useWorldTransition() {
  return useContext(WorldTransitionContext);
}

/**
 * Root-level shared-element transition bridge for Space / Culture card expansions.
 * Expands the clicked cover/card image strictly beneath the sticky navbar directly into
 * the exact destination hero frame so fading out produces zero vertical or crop shift.
 */
export function WorldTransitionProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const [bridge, setBridge] = useState<BridgeState | null>(null);
  const [arrivingWorld, setArrivingWorld] = useState<World | null>(null);
  const timers = useRef<number[]>([]);
  const rafRef = useRef<number | null>(null);

  const clearTimers = () => {
    timers.current.forEach((id) => window.clearTimeout(id));
    timers.current = [];
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  };

  useEffect(() => clearTimers, []);

  const launchWorld = useCallback(
    (world: World, src: string, alt: string, sourceEl: HTMLElement | null) => {
      setWorld(world);
      const targetPath = world === "space" ? "/space" : "/culture";

      if (typeof window === "undefined" || prefersReducedMotion() || !sourceEl) {
        navigate({ to: targetPath });
        return;
      }

      clearTimers();
      const r = sourceEl.getBoundingClientRect();
      const fromRadius = window.getComputedStyle(sourceEl).borderRadius || "0px";
      const target = estimateHeroRect();

      setArrivingWorld(world);
      setBridge({
        world,
        src,
        alt,
        phase: "from",
        from: {
          top: r.top,
          left: r.left,
          width: r.width,
          height: r.height,
        },
        target,
        fromRadius,
        snapTarget: false,
      });

      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = requestAnimationFrame(() => {
          setBridge((prev) => (prev ? { ...prev, phase: "expand" } : null));
        });
      });

      // Navigate while the bridge holds the image steady in the destination hero slot.
      timers.current.push(
        window.setTimeout(() => {
          navigate({ to: targetPath });
          window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });

          // Once the destination route renders, lock the bridge rect to the live hero pixels.
          const syncToLiveHero = (attempt = 0) => {
            const hero = document.querySelector<HTMLElement>("[data-world-hero]");
            if (hero) {
              const hr = hero.getBoundingClientRect();
              if (hr.width > 0 && hr.height > 0) {
                setBridge((prev) =>
                  prev
                    ? {
                        ...prev,
                        snapTarget: true,
                        target: {
                          top: hr.top,
                          left: hr.left,
                          width: hr.width,
                          height: hr.height,
                        },
                      }
                    : null,
                );
                return;
              }
            }
            if (attempt < 8) {
              rafRef.current = requestAnimationFrame(() => syncToLiveHero(attempt + 1));
            }
          };
          rafRef.current = requestAnimationFrame(() => syncToLiveHero(0));
        }, 420),
      );

      timers.current.push(
        window.setTimeout(() => {
          setBridge((prev) => (prev ? { ...prev, phase: "fade" } : null));
        }, 660),
      );

      timers.current.push(
        window.setTimeout(() => {
          setBridge(null);
        }, 1020),
      );
    },
    [navigate],
  );

  const clearArrival = useCallback((world: World) => {
    setArrivingWorld((prev) => (prev === world ? null : prev));
  }, []);

  const value = useMemo(
    () => ({
      activeWorldTransition: bridge?.world ?? null,
      arrivingWorld,
      launchWorld,
      clearArrival,
    }),
    [bridge?.world, arrivingWorld, launchWorld, clearArrival],
  );

  const rect = bridge ? (bridge.phase === "from" ? bridge.from : bridge.target) : null;

  return (
    <WorldTransitionContext.Provider value={value}>
      {children}
      {bridge && rect && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-[35] overflow-hidden"
        >
          <div
            className="absolute inset-0 bg-ink transition-opacity duration-500 ease-out"
            style={{
              opacity: bridge.phase === "from" ? 0 : bridge.phase === "expand" ? 0.55 : 0,
            }}
          />
          <div
            className="fixed overflow-hidden will-change-[top,left,width,height,border-radius,opacity]"
            style={{
              top: `${rect.top}px`,
              left: `${rect.left}px`,
              width: `${rect.width}px`,
              height: `${rect.height}px`,
              borderRadius: bridge.phase === "from" ? bridge.fromRadius : "0px",
              opacity: bridge.phase === "fade" ? 0 : 1,
              transition:
                bridge.phase === "fade"
                  ? "opacity 340ms cubic-bezier(0.22, 1, 0.36, 1)"
                  : bridge.snapTarget
                    ? "top 160ms ease-out, left 160ms ease-out, width 160ms ease-out, height 160ms ease-out, border-radius 220ms ease-out"
                    : "top 580ms cubic-bezier(0.22, 1, 0.36, 1), left 580ms cubic-bezier(0.22, 1, 0.36, 1), width 580ms cubic-bezier(0.22, 1, 0.36, 1), height 580ms cubic-bezier(0.22, 1, 0.36, 1), border-radius 580ms cubic-bezier(0.22, 1, 0.36, 1)",
            }}
          >
            <img
              src={bridge.src}
              alt={bridge.alt}
              className="h-full w-full object-cover transition-transform duration-500 ease-out"
              style={{
                transform: bridge.phase === "from" ? "scale(1.03)" : "scale(1)",
              }}
            />
            <div
              className="absolute inset-0 bg-gradient-to-t from-ink/90 via-ink/45 to-ink/25 transition-opacity duration-500"
              style={{ opacity: bridge.phase === "from" ? 0.55 : 1 }}
            />
          </div>
        </div>
      )}
    </WorldTransitionContext.Provider>
  );
}
