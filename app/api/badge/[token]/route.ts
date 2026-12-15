import { sql } from "@/lib/db"
import { renderBadge } from "@/lib/badge"

/**
 * Public SVG badge with the latest completed audit score of a site.
 * Only answers for sites with public_badge turned on; any other token gets a grey "n/a" badge,
 * so the endpoint never reveals whether a site exists.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  let score: number | null = null
  if (/^[a-f0-9]{24}$/.test(token)) {
    const [row] = await sql`
      SELECT a.avg_score FROM sites s
      JOIN LATERAL (SELECT avg_score FROM audits WHERE site_id = s.id AND status = 'completed' ORDER BY created_at DESC LIMIT 1) a ON true
      WHERE s.badge_token = ${token} AND s.public_badge = true
    `.catch(() => [])
    score = row?.avg_score ?? null
  }
  return new Response(renderBadge(process.env.BADGE_LABEL || "seo score", score), {
    headers: { "Content-Type": "image/svg+xml; charset=utf-8", "Cache-Control": "public, max-age=3600" },
  })
}
