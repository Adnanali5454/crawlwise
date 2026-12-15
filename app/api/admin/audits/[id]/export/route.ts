import { NextResponse } from "next/server"
import { requireAdmin } from "@/lib/admin-auth"
import { sql } from "@/lib/db"
import { parseId } from "@/lib/route-params"
import { PAGE_SORTS, pageWhere, parsePageFilters } from "@/lib/page-filters"
import { serverError } from "@/lib/api-response"
import { csvCell } from "@/lib/csv"

/** CSV of every page in the audit, one row per page, honouring the same filters as the pages list. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireAdmin()
  if (denied) return denied
  const id = parseId((await params).id)
  if (!id) return NextResponse.json({ error: "Not found" }, { status: 404 })
  try {
    const f = parsePageFilters(new URL(request.url).searchParams)
    const { where, params: p } = pageWhere(id, f)
    const rows = await sql.query(
      `SELECT url, final_url, status, ms, bytes, title, description, word_count, overall, scores, issues
       FROM audit_pages WHERE ${where} ORDER BY ${PAGE_SORTS[f.sort]}`,
      p,
    )
    const header = ["url", "final_url", "status", "ms", "bytes", "title", "description", "words", "score",
      "technical", "title_score", "meta", "content", "readability", "images", "social", "errors", "warnings", "issues"]
    const lines = [header.join(",")]
    for (const r of rows) {
      const issues = (r.issues ?? []) as { code: string; severity: string }[]
      lines.push([
        r.url, r.final_url, r.status, r.ms, r.bytes, r.title, r.description, r.word_count, r.overall,
        r.scores.technical, r.scores.title, r.scores.meta, r.scores.content, r.scores.readability, r.scores.images, r.scores.social,
        issues.filter((i) => i.severity === "error").length, issues.filter((i) => i.severity === "warning").length,
        issues.map((i) => i.code).join(" "),
      ].map(csvCell).join(","))
    }
    return new NextResponse(lines.join("\n") + "\n", {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="audit-${id}.csv"`,
      },
    })
  } catch (err) {
    return serverError(err, { tag: "audits.export" })
  }
}
