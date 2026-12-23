import { useEffect, useState } from "react";
import { Lightbulb } from "lucide-react";

const WORKFLOW_STEPS = [
  {
    id: "shape",
    label: "Shape",
    form: "Table lamp",
    heightCm: 28,
    widthCm: 22,
    grams: 340,
    priceLow: 2100,
    priceHigh: 2550,
    twistDeg: 18,
    ribs: 8,
    fuzzy: "Off",
    colorHex: "#d67a50",
    colorName: "Terracotta",
    lit: false,
    cursor: { left: "24%", top: "48%" },
  },
  {
    id: "surface",
    label: "Surface",
    form: "Table lamp",
    heightCm: 32,
    widthCm: 24,
    grams: 410,
    priceLow: 2500,
    priceHigh: 2980,
    twistDeg: 135,
    ribs: 26,
    fuzzy: "Soft matte",
    colorHex: "#d67a50",
    colorName: "Terracotta",
    lit: false,
    cursor: { left: "34%", top: "63%" },
  },
  {
    id: "colour",
    label: "Colour",
    form: "Table lamp",
    heightCm: 32,
    widthCm: 24,
    grams: 410,
    priceLow: 2500,
    priceHigh: 2980,
    twistDeg: 135,
    ribs: 26,
    fuzzy: "Soft matte",
    colorHex: "#2f7d6d",
    colorName: "Forest sage",
    lit: false,
    cursor: { left: "31%", top: "55%" },
  },
  {
    id: "light",
    label: "Light",
    form: "Table lamp",
    heightCm: 32,
    widthCm: 24,
    grams: 410,
    priceLow: 3700,
    priceHigh: 4180,
    twistDeg: 135,
    ribs: 26,
    fuzzy: "Soft matte",
    colorHex: "#e8dfd2",
    colorName: "Warm bone",
    lit: true,
    cursor: { left: "29%", top: "49%" },
  },
] as const;

const SWATCHES = ["#d67a50", "#2f7d6d", "#e8dfd2", "#353330"] as const;

/** Screen-recorded style animated workflow preview of the Bespoke Lab (/custom) workspace. */
export function CustomWorkflowPreview({
  video,
  poster,
  title,
}: {
  video?: string | undefined;
  poster?: string | undefined;
  title: string;
}) {
  const [step, setStep] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (video || paused) return;
    if (
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }
    const id = setInterval(() => {
      setStep((s) => (s + 1) % WORKFLOW_STEPS.length);
    }, 2800);
    return () => clearInterval(id);
  }, [video, paused]);

  if (video) {
    return (
      <div className="relative aspect-[16/10] w-full overflow-hidden bg-ink md:aspect-[4/3]">
        <video
          src={video}
          poster={poster}
          autoPlay
          muted
          loop
          playsInline
          aria-label={title}
          className="h-full w-full object-cover"
        />
      </div>
    );
  }

  const cur = WORKFLOW_STEPS[step] ?? WORKFLOW_STEPS[0];
  const scaleH = cur.heightCm === 28 ? 0.88 : 1;
  const heightPct = Math.round(((cur.heightCm - 12) / 30) * 100);
  const ribPct = Math.round((cur.ribs / 36) * 100);

  return (
    <div
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      className="relative aspect-[16/10] w-full select-none overflow-hidden bg-ink p-3 text-ink-foreground sm:p-4 md:aspect-[4/3]"
    >
      <div className="relative flex h-full flex-col overflow-hidden rounded-xl border border-ink-line bg-ink-soft shadow-2xl">
        {/* Top studio bar */}
        <div className="flex items-center justify-between border-b border-ink-line px-3 py-2 text-[10px]">
          <span className="font-display font-bold uppercase tracking-[0.2em] text-ink-foreground">
            Bespoke Lab
          </span>
          <span className="text-ink-muted">{cur.form} · Live preview</span>
        </div>

        {/* Interactive split: miniature controls + morphing layered piece */}
        <div className="grid min-h-0 flex-1 grid-cols-[1.05fr_1fr] gap-2 p-2.5 sm:p-3">
          {/* Left miniature controls panel */}
          <div className="flex flex-col justify-between rounded-lg border border-ink-line bg-ink/70 p-2.5">
            <div className="grid grid-cols-4 gap-1 border-b border-ink-line pb-2 text-[9px] font-semibold">
              {WORKFLOW_STEPS.map((s, idx) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setStep(idx);
                    setPaused(true);
                  }}
                  className={`rounded py-1 text-center transition-colors ${idx === step ? "bg-primary text-primary-foreground" : "text-ink-muted hover:text-ink-foreground"}`}
                >
                  {s.label}
                </button>
              ))}
            </div>

            <div className="my-auto space-y-2.5 py-2 text-[10px]">
              <div>
                <div className="flex justify-between text-ink-muted">
                  <span>Height</span>
                  <span className="tabular-nums text-ink-foreground">{cur.heightCm} cm</span>
                </div>
                <div className="mt-1 h-1.5 w-full rounded-full bg-ink-line">
                  <div
                    className="h-full rounded-full bg-primary transition-all duration-700"
                    style={{ width: `${heightPct}%` }}
                  />
                </div>
              </div>

              <div>
                <div className="flex justify-between text-ink-muted">
                  <span>Vertical ribs &amp; twist</span>
                  <span className="tabular-nums text-ink-foreground">
                    {cur.ribs} · {cur.twistDeg}°
                  </span>
                </div>
                <div className="mt-1 h-1.5 w-full rounded-full bg-ink-line">
                  <div
                    className="h-full rounded-full bg-primary transition-all duration-700"
                    style={{ width: `${ribPct}%` }}
                  />
                </div>
              </div>

              <div className="flex items-center justify-between pt-0.5">
                <span className="text-ink-muted">Filament</span>
                <div className="flex items-center gap-1.5">
                  {SWATCHES.map((hex) => (
                    <span
                      key={hex}
                      className={`h-3.5 w-3.5 rounded-full border transition-transform duration-500 ${cur.colorHex === hex ? "scale-115 border-ink-foreground ring-1 ring-primary" : "border-ink-line opacity-75"}`}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between pt-0.5">
                <span className="text-ink-muted">Fuzzy skin: {cur.fuzzy}</span>
                <span
                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[9px] font-semibold transition-colors duration-500 ${cur.lit ? "border-primary bg-primary text-primary-foreground" : "border-ink-line text-ink-muted"}`}
                >
                  <Lightbulb className="h-2.5 w-2.5" />
                  {cur.lit ? "2200K On" : "Light Off"}
                </span>
              </div>
            </div>

            <div className="flex items-center justify-between border-t border-ink-line pt-1.5 text-[9px] text-ink-muted">
              <span className="tabular-nums">
                {cur.heightCm}×{cur.widthCm} cm · ~{cur.grams} g
              </span>
              <span className="font-semibold tabular-nums text-ink-foreground">
                ₹{cur.priceLow.toLocaleString("en-IN")}–₹{cur.priceHigh.toLocaleString("en-IN")}
              </span>
            </div>
          </div>

          {/* Right live-morphing 3D-printed lamp viewport */}
          <div className="relative flex flex-col items-center justify-center overflow-hidden rounded-lg border border-ink-line bg-ink">
            {cur.lit && (
              <div
                aria-hidden
                className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_46%,rgba(255,180,90,0.34),transparent_68%)] transition-opacity duration-700"
              />
            )}
            <svg
              viewBox="0 0 180 190"
              className="relative h-full max-h-[170px] w-full transition-transform duration-700 ease-out"
              style={{ transform: `scaleY(${scaleH})` }}
              aria-hidden="true"
            >
              <defs>
                <radialGradient id="lampGlowPreview" cx="50%" cy="46%" r="55%">
                  <stop offset="0%" stopColor={cur.lit ? "#ffdca8" : cur.colorHex} stopOpacity="1" />
                  <stop offset="70%" stopColor={cur.colorHex} stopOpacity="0.96" />
                  <stop offset="100%" stopColor="#141413" stopOpacity="0.3" />
                </radialGradient>
              </defs>

              {/* Soft shadow */}
              <ellipse cx="90" cy="170" rx="46" ry="7" fill="rgba(0,0,0,0.45)" />

              {/* Base & tripod stem */}
              <path
                d="M72 167 L84 128 M108 167 L96 128 M90 169 L90 128"
                stroke="#3a3936"
                strokeWidth="4"
                strokeLinecap="round"
              />
              <ellipse cx="90" cy="127" rx="16" ry="4" fill="#2c2b29" />

              {/* Sculpted ribbed shade */}
              <path
                d="M44 114 C46 72, 62 32, 90 28 C118 32, 134 72, 136 114 C122 124, 58 124, 44 114 Z"
                fill="url(#lampGlowPreview)"
                stroke="rgba(255,255,255,0.14)"
                strokeWidth="1"
              />

              {/* Layer lines & vertical ribs reflecting surface slider */}
              {[42, 54, 66, 78, 90, 102].map((y) => (
                <path
                  key={y}
                  d={`M${54 - (y - 42) * 0.12} ${y} Q90 ${y + 6} ${126 + (y - 42) * 0.12} ${y}`}
                  fill="none"
                  stroke={cur.lit ? "rgba(255,244,218,0.42)" : "rgba(0,0,0,0.22)"}
                  strokeWidth="1.2"
                />
              ))}
              {cur.ribs > 12 &&
                [-26, -15, -5, 5, 15, 26].map((dx) => (
                  <path
                    key={dx}
                    d={`M${90 + dx * 0.45} 31 Q${90 + dx * 1.35 + 4} 75 ${90 + dx * 1.45} 118`}
                    fill="none"
                    stroke={cur.lit ? "rgba(255,230,185,0.38)" : "rgba(255,255,255,0.16)"}
                    strokeWidth="1.2"
                  />
                ))}
            </svg>
            <span className="mt-1 text-[9px] uppercase tracking-[0.18em] text-ink-muted">
              {cur.colorName}
            </span>
          </div>
        </div>

        {/* Simulated recorded pointer gliding across controls */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute z-20 transition-all duration-700 ease-out motion-reduce:hidden"
          style={{ left: cur.cursor.left, top: cur.cursor.top }}
        >
          <span className="absolute -left-1 -top-1 h-4 w-4 rounded-full border border-primary/80 animate-ping" />
          <svg viewBox="0 0 24 24" className="relative h-4 w-4 drop-shadow-[0_2px_4px_rgba(0,0,0,0.85)]" fill="none">
            <path
              d="M4 2.5L20 11.2L12.6 13.4L9.5 20.5L4 2.5Z"
              fill="var(--ink-foreground)"
              stroke="var(--ink)"
              strokeWidth="1.75"
              strokeLinejoin="round"
            />
          </svg>
        </div>
      </div>
    </div>
  );
}
