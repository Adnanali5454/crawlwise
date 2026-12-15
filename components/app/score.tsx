// components/app/score.tsx
import { cn } from "@/lib/utils"

export function scoreTone(score: number | null | undefined): string {
  if (score === null || score === undefined) return "text-muted-foreground"
  if (score >= 90) return "text-emerald-600"
  if (score >= 75) return "text-lime-600"
  if (score >= 50) return "text-amber-600"
  return "text-red-600"
}

function strokeTone(score: number): string {
  if (score >= 90) return "stroke-emerald-500"
  if (score >= 75) return "stroke-lime-500"
  if (score >= 50) return "stroke-amber-500"
  return "stroke-red-500"
}

function barTone(score: number): string {
  if (score >= 90) return "bg-emerald-500"
  if (score >= 75) return "bg-lime-500"
  if (score >= 50) return "bg-amber-500"
  return "bg-red-500"
}

/** Circular score gauge, 0-100. */
export function ScoreRing({ score, size = 112, label }: { score: number | null; size?: number; label?: string }) {
  const r = 42
  const c = 2 * Math.PI * r
  const value = score ?? 0
  return (
    <div className="relative inline-flex flex-col items-center" style={{ width: size }}>
      <svg viewBox="0 0 100 100" width={size} height={size} className="-rotate-90" aria-hidden>
        <circle cx="50" cy="50" r={r} className="fill-none stroke-muted" strokeWidth="9" />
        {score !== null && (
          <circle
            cx="50" cy="50" r={r} strokeWidth="9" strokeLinecap="round"
            className={cn("fill-none transition-[stroke-dashoffset] duration-700", strokeTone(value))}
            strokeDasharray={c} strokeDashoffset={c - (c * value) / 100}
          />
        )}
      </svg>
      <span className={cn("absolute font-semibold tabular-nums", scoreTone(score))} style={{ top: size / 2 - size * 0.16, fontSize: size * 0.28 }}>
        {score ?? "–"}
      </span>
      {label && <span className="mt-1 text-xs text-muted-foreground">{label}</span>}
    </div>
  )
}

/** Horizontal bar with the score at the end. */
export function ScoreBar({ label, score, previous }: { label: string; score: number; previous?: number | null }) {
  const delta = previous === null || previous === undefined ? null : score - previous
  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between text-sm">
        <span className="capitalize">{label}</span>
        <span className="tabular-nums">
          <span className={cn("font-medium", scoreTone(score))}>{score}</span>
          {delta !== null && delta !== 0 && (
            <span className={cn("ml-2 text-xs", delta > 0 ? "text-emerald-600" : "text-red-600")}>{delta > 0 ? `+${delta}` : delta}</span>
          )}
        </span>
      </div>
      <div className="h-2 rounded-full bg-muted">
        <div className={cn("h-2 rounded-full transition-[width] duration-700", barTone(score))} style={{ width: `${score}%` }} />
      </div>
    </div>
  )
}

export function Delta({ now, before }: { now: number | null | undefined; before: number | null | undefined }) {
  if (now === null || now === undefined || before === null || before === undefined || now === before) return null
  const d = now - before
  return <span className={cn("text-xs font-medium", d > 0 ? "text-emerald-600" : "text-red-600")}>{d > 0 ? `▲ ${d}` : `▼ ${-d}`}</span>
}

const SEVERITY_STYLE: Record<string, string> = {
  error: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300",
  warning: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
  info: "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300",
}

export function SeverityPill({ severity }: { severity: string }) {
  return <span className={cn("inline-flex rounded-full px-2 py-0.5 text-xs font-medium capitalize", SEVERITY_STYLE[severity] ?? "bg-muted")}>{severity}</span>
}

/** Tiny SVG line of scores, oldest on the left. */
export function Sparkline({ values, width = 120, height = 32 }: { values: number[]; width?: number; height?: number }) {
  if (values.length < 2) return <span className="text-xs text-muted-foreground">Not enough audits yet</span>
  const step = width / (values.length - 1)
  const y = (v: number) => height - 2 - ((height - 4) * v) / 100
  const d = values.map((v, i) => `${i ? "L" : "M"}${(i * step).toFixed(1)},${y(v).toFixed(1)}`).join(" ")
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-label={`Score trend: ${values.join(", ")}`}>
      <path d={d} className="fill-none stroke-primary" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={(values.length - 1) * step} cy={y(values[values.length - 1])} r="2.5" className="fill-primary" />
    </svg>
  )
}
