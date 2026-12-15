import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { describif, hasIntegrationDb } from "./setup"
import { startFixtureSite } from "../helpers/fixture-site"

const outbox: { to: string; subject: string; html: string }[] = []
vi.mock("@/lib/mailer", () => ({
  isMailConfigured: () => true,
  sendMail: async (m: { to: string; subject: string; html: string }) => { outbox.push(m) },
}))

describif(hasIntegrationDb())("audit flow (database)", () => {
  let site: Awaited<ReturnType<typeof startFixtureSite>>
  let sql: typeof import("@/lib/db").sql
  let lib: typeof import("@/lib/sites")
  let jobs: typeof import("@/lib/jobs")

  beforeAll(async () => {
    process.env.ALLOW_PRIVATE_HOSTS = "true"
    process.env.CRAWL_DELAY_MS = "1"
    site = await startFixtureSite()
    sql = (await import("@/lib/db")).sql
    lib = await import("@/lib/sites")
    jobs = await import("@/lib/jobs")
  })
  afterAll(async () => {
    await site.close()
    await (await import("@/lib/db")).closeDb()
  })
  beforeEach(async () => {
    await sql`DELETE FROM sites`
    await sql`DELETE FROM job_leases`
    outbox.length = 0
  })

  async function addSite(extra: Record<string, unknown> = {}) {
    const parsed = await lib.parseSiteInput({ url: site.origin, name: "Fixture", notify_email: "owner@example.com", ...extra }, { create: true })
    if ("error" in parsed) throw new Error(parsed.error)
    const v = parsed.value
    const [row] = await sql`INSERT INTO sites (name, url, notify_email, public_badge) VALUES (${v.name}, ${v.url}, ${v.notify_email}, ${v.public_badge ?? false}) RETURNING *`
    return row
  }

  it("runs a queued audit end to end and stores pages, summary and site issues", async () => {
    const s = await addSite()
    const q = await lib.queueAudit(s.id)
    expect(q.existing).toBe(false)
    expect((await lib.queueAudit(s.id)).existing).toBe(true) // one open audit per site

    expect(await lib.runNextQueuedAudit()).toBe(q.id)
    const [a] = await sql`SELECT * FROM audits WHERE id = ${q.id}`
    expect(a.status).toBe("completed")
    expect(a.pages_crawled).toBe(6)
    expect(a.avg_score).toBeGreaterThan(0)
    expect(a.summary.robotsTxt).toBe(true)
    expect(a.summary.topIssues.length).toBeGreaterThan(0)
    expect(a.site_issues.map((i: any) => i.code)).toContain("site.broken_link")
    const pages = await sql`SELECT url, overall, facts FROM audit_pages WHERE audit_id = ${q.id} ORDER BY overall`
    expect(pages).toHaveLength(6)
    expect(pages[0].overall).toBe(0) // the 404
    expect(pages[0].facts.internalLinks).toBeUndefined() // stored compactly
    expect(await lib.runNextQueuedAudit()).toBeNull()
  })

  it("emails the report with the score change", async () => {
    const s = await addSite()
    for (let i = 0; i < 2; i++) {
      await lib.queueAudit(s.id)
      await lib.runNextQueuedAudit()
    }
    expect(outbox).toHaveLength(2)
    expect(outbox[0].to).toBe("owner@example.com")
    expect(outbox[1].subject).toMatch(/Fixture/)
    expect(outbox[1].html).toContain("since last audit")
  })

  it("fails an audit whose start URL cannot be reached, without blocking the site", async () => {
    const [s] = await sql`INSERT INTO sites (name, url) VALUES ('Down', 'http://127.0.0.1:1/') RETURNING id`
    const q = await lib.queueAudit(s.id)
    await lib.runNextQueuedAudit()
    const [a] = await sql`SELECT status, pages_crawled FROM audits WHERE id = ${q.id}`
    expect(["completed", "failed"]).toContain(a.status)
    expect((await lib.queueAudit(s.id)).existing).toBe(false)
  })

  it("fails audits whose worker stopped sending heartbeats", async () => {
    const s = await addSite()
    const [stale] = await sql`
      INSERT INTO audits (site_id, status, started_at, heartbeat_at) VALUES (${s.id}, 'running', NOW() - INTERVAL '1 hour', NOW() - INTERVAL '1 hour') RETURNING id
    `
    await lib.runNextQueuedAudit()
    const [a] = await sql`SELECT status, error FROM audits WHERE id = ${stale.id}`
    expect(a.status).toBe("failed")
    expect(a.error).toMatch(/stopped responding/)
  })

  it("queues scheduled audits only when the last one is older than the interval", async () => {
    const s = await addSite()
    await sql`UPDATE sites SET schedule = 'daily' WHERE id = ${s.id}`
    expect(await lib.queueScheduledAudits()).toBe(1)
    expect(await lib.queueScheduledAudits()).toBe(0)
    await sql`UPDATE audits SET status = 'completed', created_at = NOW() - INTERVAL '2 days' WHERE site_id = ${s.id}`
    expect(await lib.queueScheduledAudits()).toBe(1)
  })

  it("runs a tick under a lease so two workers never crawl at once", async () => {
    const s = await addSite()
    await lib.queueAudit(s.id)
    const [first, second] = await Promise.all([jobs.runTick(), jobs.runTick()])
    const ran = [first, second].filter(Boolean)
    expect(ran).toHaveLength(1)
    expect(ran[0]!.ran).toHaveLength(1)
  })

  it("serves the badge only for sites that publish it", async () => {
    const { GET } = await import("@/app/api/badge/[token]/route")
    const s = await addSite({ public_badge: true })
    await lib.queueAudit(s.id)
    await lib.runNextQueuedAudit()
    const [{ avg_score }] = await sql`SELECT avg_score FROM audits WHERE site_id = ${s.id}`
    const call = async (token: string) => (await GET(new Request("http://x/"), { params: Promise.resolve({ token }) })).text()
    expect(await call(s.badge_token)).toContain(`>${avg_score}<`)
    await sql`UPDATE sites SET public_badge = false WHERE id = ${s.id}`
    expect(await call(s.badge_token)).toContain(">n/a<")
    expect(await call("not-a-token")).toContain(">n/a<")
  })
})
