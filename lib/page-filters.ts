// lib/page-filters.ts
// Shared filter parsing for the audit pages list and its CSV export.

export const PAGE_SORTS = {
  score: "overall ASC, url",
  "-score": "overall DESC, url",
  url: "url",
  slow: "ms DESC, url",
  heavy: "bytes DESC, url",
  words: "word_count ASC, url",
} as const

export interface PageFilters {
  q: string | null
  issue: string | null
  severity: "error" | "warning" | "info" | null
  status: "ok" | "redirect" | "error" | null
  sort: keyof typeof PAGE_SORTS
}

export function parsePageFilters(search: URLSearchParams): PageFilters {
  const q = search.get("q")?.trim().slice(0, 200) || null
  const issueRaw = search.get("issue")?.trim() || null
  const issue = issueRaw && /^[a-z0-9_.]{1,64}$/.test(issueRaw) ? issueRaw : null
  const sev = search.get("severity")
  const severity = sev === "error" || sev === "warning" || sev === "info" ? sev : null
  const st = search.get("status")
  const status = st === "ok" || st === "redirect" || st === "error" ? st : null
  const sortRaw = search.get("sort") || "score"
  const sort = (sortRaw in PAGE_SORTS ? sortRaw : "score") as keyof typeof PAGE_SORTS
  return { q, issue, severity, status, sort }
}

/** Builds a parameterised WHERE clause. Only fixed SQL fragments are concatenated; every value is a bind parameter. */
export function pageWhere(auditId: number, f: PageFilters): { where: string; params: unknown[] } {
  const params: unknown[] = [auditId]
  const parts = ["audit_id = $1"]
  if (f.q) {
    params.push(`%${f.q.replace(/[\\%_]/g, (c) => "\\" + c)}%`)
    parts.push(`(url ILIKE $${params.length} OR title ILIKE $${params.length})`)
  }
  if (f.issue) {
    params.push(JSON.stringify([{ code: f.issue }]))
    parts.push(`issues @> $${params.length}::jsonb`)
  }
  if (f.severity) {
    params.push(JSON.stringify([{ severity: f.severity }]))
    parts.push(`issues @> $${params.length}::jsonb`)
  }
  if (f.status === "ok") parts.push("status BETWEEN 200 AND 299")
  if (f.status === "redirect") parts.push("final_url <> url")
  if (f.status === "error") parts.push("(status = 0 OR status >= 400)")
  return { where: parts.join(" AND "), params }
}
