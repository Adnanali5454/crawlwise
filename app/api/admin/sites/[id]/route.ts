import { NextResponse } from "next/server"
import { requireAdmin } from "@/lib/admin-auth"
import { sql } from "@/lib/db"
import { parseSiteInput } from "@/lib/sites"
import { parseId } from "@/lib/route-params"
import { serverError } from "@/lib/api-response"

type Ctx = { params: Promise<{ id: string }> }

/** One site, its audit history (newest first, up to 50) and the score trend. */
export async function GET(_req: Request, { params }: Ctx) {
  const denied = await requireAdmin()
  if (denied) return denied
  const id = parseId((await params).id)
  if (!id) return NextResponse.json({ error: "Not found" }, { status: 404 })
  try {
    const [site] = await sql`SELECT * FROM sites WHERE id = ${id}`
    if (!site) return NextResponse.json({ error: "Not found" }, { status: 404 })
    const audits = await sql`
      SELECT id, status, trigger, pages_crawled, avg_score, errors, warnings, notices, error, created_at, started_at, completed_at,
        summary->'categories' AS categories
      FROM audits WHERE site_id = ${id} ORDER BY created_at DESC LIMIT 50
    `
    return NextResponse.json({ site, audits })
  } catch (err) {
    return serverError(err, { tag: "sites.get" })
  }
}

export async function PATCH(request: Request, { params }: Ctx) {
  const denied = await requireAdmin()
  if (denied) return denied
  const id = parseId((await params).id)
  if (!id) return NextResponse.json({ error: "Not found" }, { status: 404 })
  const parsed = await parseSiteInput(await request.json().catch(() => null), { create: false })
  if ("error" in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 })
  const v = parsed.value
  try {
    const [site] = await sql`
      UPDATE sites SET
        name = COALESCE(${v.name ?? null}, name),
        url = COALESCE(${v.url ?? null}, url),
        max_pages = COALESCE(${v.max_pages ?? null}, max_pages),
        schedule = COALESCE(${v.schedule ?? null}, schedule),
        notify_email = CASE WHEN ${"notify_email" in v} THEN ${v.notify_email ?? null} ELSE notify_email END,
        public_badge = COALESCE(${v.public_badge ?? null}, public_badge),
        badge_token = CASE WHEN ${v.public_badge === false} THEN substr(md5(random()::text || clock_timestamp()::text), 1, 24) ELSE badge_token END,
        updated_at = NOW()
      WHERE id = ${id}
      RETURNING *
    `
    if (!site) return NextResponse.json({ error: "Not found" }, { status: 404 })
    return NextResponse.json({ site })
  } catch (err) {
    return serverError(err, { tag: "sites.update" })
  }
}

/** Deletes the site and, through ON DELETE CASCADE, every audit and page result it has. */
export async function DELETE(_req: Request, { params }: Ctx) {
  const denied = await requireAdmin()
  if (denied) return denied
  const id = parseId((await params).id)
  if (!id) return NextResponse.json({ error: "Not found" }, { status: 404 })
  try {
    const rows = await sql`DELETE FROM sites WHERE id = ${id} RETURNING id`
    if (!rows.length) return NextResponse.json({ error: "Not found" }, { status: 404 })
    return NextResponse.json({ ok: true })
  } catch (err) {
    return serverError(err, { tag: "sites.delete" })
  }
}
