import { NextResponse } from "next/server"
import { requireAdmin } from "@/lib/admin-auth"
import { sql } from "@/lib/db"
import { parseId } from "@/lib/route-params"
import { serverError } from "@/lib/api-response"

type Ctx = { params: Promise<{ id: string }> }

/** Audit detail: totals, summary, site-wide issues, the previous completed audit for comparison and the worst pages. */
export async function GET(_req: Request, { params }: Ctx) {
  const denied = await requireAdmin()
  if (denied) return denied
  const id = parseId((await params).id)
  if (!id) return NextResponse.json({ error: "Not found" }, { status: 404 })
  try {
    const [audit] = await sql`
      SELECT a.*, s.name AS site_name, s.url AS site_url FROM audits a JOIN sites s ON s.id = a.site_id WHERE a.id = ${id}
    `
    if (!audit) return NextResponse.json({ error: "Not found" }, { status: 404 })
    const [previous] = await sql`
      SELECT id, avg_score, errors, warnings, notices, pages_crawled, summary->'categories' AS categories, completed_at
      FROM audits WHERE site_id = ${audit.site_id} AND status = 'completed' AND created_at < ${audit.created_at}
      ORDER BY created_at DESC LIMIT 1
    `
    const worst = await sql`
      SELECT url, status, overall, title, jsonb_array_length(issues) AS issue_count
      FROM audit_pages WHERE audit_id = ${id} ORDER BY overall ASC, url LIMIT 10
    `
    return NextResponse.json({ audit, previous: previous ?? null, worst })
  } catch (err) {
    return serverError(err, { tag: "audits.get" })
  }
}

/** Delete one audit and its page results. A running audit cannot be deleted. */
export async function DELETE(_req: Request, { params }: Ctx) {
  const denied = await requireAdmin()
  if (denied) return denied
  const id = parseId((await params).id)
  if (!id) return NextResponse.json({ error: "Not found" }, { status: 404 })
  try {
    const rows = await sql`DELETE FROM audits WHERE id = ${id} AND status <> 'running' RETURNING id`
    if (!rows.length) return NextResponse.json({ error: "Not found, or still running" }, { status: 409 })
    return NextResponse.json({ ok: true })
  } catch (err) {
    return serverError(err, { tag: "audits.delete" })
  }
}
