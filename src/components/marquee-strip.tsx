import { useEffect, useRef, useState, type CSSProperties } from "react";

const REPEAT_COUNT = 8;

/**
 * Infinite horizontal marquee with matched px/sec velocity across pages
 * and literal whitespace preservation (`whitespace-pre`) so CMS spacing edits render accurately.
 */
export function MarqueeStrip({
  text,
  speedPxPerSec = 36,
  className = "bg-ink py-4 text-ink-foreground",
  textClassName = "font-display text-xl font-semibold uppercase",
  style,
}: {
  text: string;
  speedPxPerSec?: number | string | undefined;
  className?: string;
  textClassName?: string;
  style?: CSSProperties | undefined;
}) {
  const halfRef = useRef<HTMLDivElement>(null);
  const [durationSec, setDurationSec] = useState(28);
  const rawText = typeof text === "string" ? text : "";
  const numericSpeed = Math.min(200, Math.max(12, Number(speedPxPerSec) || 36));

  useEffect(() => {
    const el = halfRef.current;
    if (!el) return;
    const measure = () => {
      const w = el.scrollWidth;
      if (w > 0) {
        setDurationSec(Math.max(4, +(w / numericSpeed).toFixed(2)));
      }
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [rawText, numericSpeed, style?.fontFamily, style?.fontSize]);

  if (!rawText) return null;

  const track = (hidden?: boolean) => (
    <div
      ref={hidden ? undefined : halfRef}
      aria-hidden={hidden || undefined}
      className="flex shrink-0 items-center"
    >
      {Array.from({ length: REPEAT_COUNT }).map((_, n) => (
        <span key={n} className="whitespace-pre px-6">
          {rawText}
        </span>
      ))}
    </div>
  );

  return (
    <div className={`overflow-hidden ${className}`}>
      <div
        className={`marquee-track flex w-max items-center ${textClassName}`}
        style={{
          ...style,
          animation: `marquee ${durationSec}s linear infinite`,
        }}
      >
        {track(false)}
        {track(true)}
      </div>
    </div>
  );
}
