import { NextResponse, after } from "next/server"
import { requireAdmin } from "@/lib/admin-auth"
import { sql } from "@/lib/db"
import { queueAudit } from "@/lib/sites"
import { kickAudits } from "@/lib/jobs"
import { parseId } from "@/lib/route-params"
import { serverError } from "@/lib/api-response"

/** Queue an audit for the site and start the worker after the response is sent. */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireAdmin()
  if (denied) return denied
  const id = parseId((await params).id)
  if (!id) return NextResponse.json({ error: "Not found" }, { status: 404 })
  try {
    const [site] = await sql`SELECT id FROM sites WHERE id = ${id}`
    if (!site) return NextResponse.json({ error: "Not found" }, { status: 404 })
    const audit = await queueAudit(id, "manual")
    after(kickAudits)
    return NextResponse.json(audit, { status: audit.existing ? 200 : 202 })
  } catch (err) {
    return serverError(err, { tag: "audits.queue" })
  }
}
