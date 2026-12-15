// lib/sites.ts
// Sites and audits: storage, validation and the audit runner that persists crawl results.
import { sql } from "@/lib/db"
import { crawlSite } from "@/lib/audit/crawler"
import { assertPublicUrl, BlockedHostError } from "@/lib/audit/fetcher"
import type { PageResult } from "@/lib/audit/types"
import { summarize } from "@/lib/audit/summarize"

export const SCHEDULES = ["off", "daily", "weekly", "monthly"] as const
export type Schedule = (typeof SCHEDULES)[number]

export interface SiteInput {
  name?: string
  url?: string
  max_pages?: number
  schedule?: Schedule
  notify_email?: string | null
  public_badge?: boolean
}

/** Validate a create/update body. Fields that are absent stay absent (PATCH semantics). */
export async function parseSiteInput(body: any, { create }: { create: boolean }): Promise<{ value: SiteInput } | { error: string }> {
  if (!body || typeof body !== "object") return { error: "Invalid JSON body" }
  const out: SiteInput = {}
  if ("url" in body || create) {
    const raw = String(body.url ?? "").trim()
    const withScheme = /^https?:\/\//i.test(raw) ? raw : raw ? `https://${raw}` : ""
    if (!withScheme) return { error: "URL required" }
    try {
      const u = await assertPublicUrl(withScheme)
      u.hash = ""
      out.url = u.toString()
    } catch (err) {
      return { error: err instanceof BlockedHostError ? err.message : "Invalid URL" }
    }
  }
  if ("name" in body || create) {
    out.name = String(body.name ?? "").trim().slice(0, 120) || (out.url ? new URL(out.url).hostname : "")
    if (!out.name) return { error: "Name required" }
  }
  if ("max_pages" in body) {
    const n = Number(body.max_pages)
    if (!Number.isInteger(n) || n < 1 || n > maxPagesCap()) return { error: `max_pages must be 1-${maxPagesCap()}` }
    out.max_pages = n
  }
  if ("schedule" in body) {
    if (!SCHEDULES.includes(body.schedule)) return { error: `schedule must be one of ${SCHEDULES.join(", ")}` }
    out.schedule = body.schedule
  }
  if ("notify_email" in body) {
    const e = String(body.notify_email ?? "").trim()
    if (e && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) return { error: "notify_email must be an email address" }
    out.notify_email = e || null
  }
  if ("public_badge" in body) out.public_badge = body.public_badge === true
  return { value: out }
}

export const maxPagesCap = () => Math.max(1, Math.min(10_000, Number(process.env.MAX_PAGES_PER_AUDIT) || 500))

export async function queueAudit(siteId: number, trigger: "manual" | "schedule" | "api" = "manual"): Promise<{ id: number; existing: boolean }> {
  // One queued or running audit per site at a time.
  const [open] = await sql`SELECT id FROM audits WHERE site_id = ${siteId} AND status IN ('queued', 'running') LIMIT 1`
  if (open) return { id: open.id, existing: true }
  const [row] = await sql`INSERT INTO audits (site_id, trigger) VALUES (${siteId}, ${trigger}) RETURNING id`
  return { id: row.id, existing: false }
}

const ISSUE_CAP = 100

function pageRow(auditId: number, p: PageResult) {
  const { internalLinks, externalLinks, images, ...facts } = p.facts
  return {
    audit_id: auditId,
    url: p.facts.url,
    final_url: p.facts.finalUrl,
    status: p.facts.status,
    ms: p.facts.ms,
    bytes: p.facts.bytes,
    title: p.facts.title.slice(0, 500) || null,
    description: p.facts.description.slice(0, 1000) || null,
    word_count: p.facts.wordCount,
    overall: p.scores.overall,
    scores: p.scores,
    issues: p.issues.slice(0, ISSUE_CAP),
    // Keep facts compact: counts instead of every link and image.
    facts: {
      ...facts,
      internalLinkCount: internalLinks.length,
      externalLinkCount: externalLinks.length,
      imageCount: images.length,
      imagesWithoutAlt: images.filter((i) => i.alt === null).map((i) => i.src).slice(0, 50),
    },
  }
}

async function savePage(auditId: number, p: PageResult, done: number) {
  const r = pageRow(auditId, p)
  await sql`
    INSERT INTO audit_pages (audit_id, url, final_url, status, ms, bytes, title, description, word_count, overall, scores, issues, facts)
    VALUES (${r.audit_id}, ${r.url}, ${r.final_url}, ${r.status}, ${r.ms}, ${r.bytes}, ${r.title}, ${r.description}, ${r.word_count},
            ${r.overall}, ${JSON.stringify(r.scores)}, ${JSON.stringify(r.issues)}, ${JSON.stringify(r.facts)})
    ON CONFLICT (audit_id, url) DO NOTHING
  `
  await sql`UPDATE audits SET pages_crawled = ${done}, heartbeat_at = NOW() WHERE id = ${auditId}`
}

/** Run one queued audit to completion. Returns the audit id, or null when nothing was queued. */
export async function runNextQueuedAudit(): Promise<number | null> {
  // Audits whose worker died (no heartbeat for 15 minutes) are failed so they never block their site.
  await sql`
    UPDATE audits SET status = 'failed', error = 'The audit stopped responding', completed_at = NOW()
    WHERE status = 'running' AND COALESCE(heartbeat_at, started_at) < NOW() - INTERVAL '15 minutes'
  `
  const [audit] = await sql`
    UPDATE audits SET status = 'running', started_at = NOW(), heartbeat_at = NOW()
    WHERE id = (SELECT id FROM audits WHERE status = 'queued' ORDER BY created_at LIMIT 1 FOR UPDATE SKIP LOCKED)
    RETURNING id, site_id
  `
  if (!audit) return null
  const [site] = await sql`SELECT * FROM sites WHERE id = ${audit.site_id}`
  try {
    const result = await crawlSite(site.url, {
      maxPages: Math.min(site.max_pages, maxPagesCap()),
      concurrency: Number(process.env.CRAWL_CONCURRENCY) || 3,
      delayMs: Number(process.env.CRAWL_DELAY_MS) || 250,
      onPage: (p, done) => savePage(audit.id, p, done),
    })
    await sql`
      UPDATE audits SET status = 'completed', completed_at = NOW(), pages_crawled = ${result.pages.length},
        avg_score = ${result.avgScore}, errors = ${result.counts.error}, warnings = ${result.counts.warning}, notices = ${result.counts.info},
        summary = ${JSON.stringify(summarize(result))}, site_issues = ${JSON.stringify(result.siteIssues)}
      WHERE id = ${audit.id}
    `
    await import("@/lib/report").then((m) => m.sendAuditReport(audit.id)).catch((e) => console.error("[audit] report email:", e))
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    await sql`UPDATE audits SET status = 'failed', error = ${message.slice(0, 500)}, completed_at = NOW() WHERE id = ${audit.id}`
  }
  return audit.id
}

const INTERVAL: Record<Exclude<Schedule, "off">, string> = { daily: "1 day", weekly: "7 days", monthly: "1 month" }

/** Queue an audit for every scheduled site whose last audit is older than its interval. */
export async function queueScheduledAudits(): Promise<number> {
  let queued = 0
  for (const [schedule, interval] of Object.entries(INTERVAL)) {
    const due = await sql.query(
      `SELECT s.id FROM sites s
       WHERE s.schedule = $1
         AND NOT EXISTS (SELECT 1 FROM audits a WHERE a.site_id = s.id AND (a.status IN ('queued','running') OR a.created_at > NOW() - $2::interval))`,
      [schedule, interval],
    )
    for (const row of due) {
      const r = await queueAudit(row.id, "schedule")
      if (!r.existing) queued++
    }
  }
  return queued
}
