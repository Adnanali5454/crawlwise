// lib/audit/summarize.ts
import type { CrawlSummary } from "@/lib/audit/types"

/** Category averages and the most common issue codes, stored on the audit for fast dashboards. */
export function summarize(result: CrawlSummary) {
  const keys = ["technical", "title", "meta", "content", "readability", "images", "social"] as const
  const categories = Object.fromEntries(
    keys.map((k) => [k, result.pages.length ? Math.round(result.pages.reduce((s, p) => s + p.scores[k], 0) / result.pages.length) : 0]),
  )
  const byCode = new Map<string, { code: string; severity: string; category: string; message: string; pages: number }>()
  for (const p of result.pages) {
    for (const i of p.issues) {
      const cur = byCode.get(i.code)
      if (cur) cur.pages++
      else byCode.set(i.code, { code: i.code, severity: i.severity, category: i.category, message: i.message, pages: 1 })
    }
  }
  const rank = { error: 0, warning: 1, info: 2 } as Record<string, number>
  const topIssues = [...byCode.values()].sort((a, b) => rank[a.severity] - rank[b.severity] || b.pages - a.pages).slice(0, 40)
  return {
    categories,
    topIssues,
    robotsTxt: result.robotsTxt,
    sitemapUrls: result.sitemapUrls,
    skippedByRobots: result.skippedByRobots,
    statusCounts: result.pages.reduce<Record<string, number>>((acc, p) => {
      const k = p.facts.status === 0 ? "failed" : `${Math.floor(p.facts.status / 100)}xx`
      acc[k] = (acc[k] || 0) + 1
      return acc
    }, {}),
  }
}
