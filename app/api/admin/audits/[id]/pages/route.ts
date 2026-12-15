import { NextResponse } from "next/server"
import { requireAdmin } from "@/lib/admin-auth"
import { sql } from "@/lib/db"
import { parseId } from "@/lib/route-params"
import { PAGE_SORTS, pageWhere, parsePageFilters } from "@/lib/page-filters"
import { serverError } from "@/lib/api-response"

/**
 * Page results of one audit.
 * Query: q (url or title contains), issue (issue code), severity, status (ok|redirect|error),
 * sort (score|-score|url|slow|heavy|words), page (1-based), limit (max 200), url (exact url: returns that page in full).
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireAdmin()
  if (denied) return denied
  const id = parseId((await params).id)
  if (!id) return NextResponse.json({ error: "Not found" }, { status: 404 })
  const search = new URL(request.url).searchParams
  try {
    const exact = search.get("url")
    if (exact) {
      const [page] = await sql`SELECT * FROM audit_pages WHERE audit_id = ${id} AND url = ${exact}`
      if (!page) return NextResponse.json({ error: "Not found" }, { status: 404 })
      return NextResponse.json({ page })
    }
    const f = parsePageFilters(search)
    const limit = Math.min(200, Math.max(1, Number(search.get("limit")) || 50))
    const pageNo = Math.max(1, Number(search.get("page")) || 1)
    const { where, params: p } = pageWhere(id, f)
    const [{ total }] = await sql.query(`SELECT COUNT(*)::int AS total FROM audit_pages WHERE ${where}`, p)
    const rows = await sql.query(
      `SELECT url, final_url, status, ms, bytes, title, word_count, overall, scores, issues
       FROM audit_pages WHERE ${where} ORDER BY ${PAGE_SORTS[f.sort]} LIMIT ${limit} OFFSET ${(pageNo - 1) * limit}`,
      p,
    )
    return NextResponse.json({ pages: rows, total, page: pageNo, limit })
  } catch (err) {
    return serverError(err, { tag: "audits.pages" })
  }
}
