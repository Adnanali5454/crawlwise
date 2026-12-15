import { NextResponse } from "next/server"
import { after } from "next/server"
import { requireAdmin } from "@/lib/admin-auth"
import { sql } from "@/lib/db"
import { parseSiteInput, queueAudit } from "@/lib/sites"
import { kickAudits } from "@/lib/jobs"
import { serverError } from "@/lib/api-response"

/** List sites with their latest audit. */
export async function GET() {
  const denied = await requireAdmin()
  if (denied) return denied
  try {
    const rows = await sql`
      SELECT s.id, s.name, s.url, s.max_pages, s.schedule, s.notify_email, s.public_badge, s.badge_token, s.created_at,
        a.id AS last_audit_id, a.status AS last_status, a.avg_score AS last_score, a.pages_crawled AS last_pages,
        a.errors AS last_errors, a.warnings AS last_warnings, a.completed_at AS last_completed_at,
        prev.avg_score AS prev_score
      FROM sites s
      LEFT JOIN LATERAL (SELECT * FROM audits WHERE site_id = s.id ORDER BY created_at DESC LIMIT 1) a ON true
      LEFT JOIN LATERAL (
        SELECT avg_score FROM audits WHERE site_id = s.id AND status = 'completed' AND id <> COALESCE(a.id, 0)
        ORDER BY created_at DESC LIMIT 1
      ) prev ON true
      ORDER BY s.created_at DESC
    `
    return NextResponse.json({ sites: rows })
  } catch (err) {
    return serverError(err, { tag: "sites.list" })
  }
}

/** Create a site. Pass `audit: true` to queue the first audit straight away. */
export async function POST(request: Request) {
  const denied = await requireAdmin()
  if (denied) return denied
  const body = await request.json().catch(() => null)
  const parsed = await parseSiteInput(body, { create: true })
  if ("error" in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 })
  const v = parsed.value
  try {
    const [site] = await sql`
      INSERT INTO sites (name, url, max_pages, schedule, notify_email, public_badge)
      VALUES (${v.name}, ${v.url}, ${v.max_pages ?? 200}, ${v.schedule ?? "off"}, ${v.notify_email ?? null}, ${v.public_badge ?? false})
      RETURNING *
    `
    let auditId: number | null = null
    if (body?.audit === true) {
      auditId = (await queueAudit(site.id, "manual")).id
      after(kickAudits)
    }
    return NextResponse.json({ site, auditId }, { status: 201 })
  } catch (err) {
    return serverError(err, { tag: "sites.create" })
  }
}
