/**
 * Background jobs, run from the in-process scheduler (instrumentation.ts) or GET /api/cron/tick.
 * A database lease stops two app instances from crawling at the same time.
 */
import crypto from "crypto"
import { sql } from "@/lib/db"
import { queueScheduledAudits, runNextQueuedAudit } from "@/lib/sites"

export async function withLease<T>(name: string, ttlSeconds: number, fn: () => Promise<T>): Promise<T | null> {
  const holder = `${process.pid}-${crypto.randomBytes(6).toString("hex")}`
  const [got] = await sql`
    INSERT INTO job_leases (name, holder, expires_at)
    VALUES (${name}, ${holder}, NOW() + make_interval(secs => ${ttlSeconds}))
    ON CONFLICT (name) DO UPDATE SET holder = EXCLUDED.holder, expires_at = EXCLUDED.expires_at
      WHERE job_leases.expires_at < NOW()
    RETURNING name
  `
  if (!got) return null
  try {
    return await fn()
  } finally {
    await sql`DELETE FROM job_leases WHERE name = ${name} AND holder = ${holder}`.catch(() => {})
  }
}

/** One tick: queue scheduled audits, then run queued audits (one at a time) for up to a few minutes. */
export async function runTick(): Promise<{ queued: number; ran: number[] } | null> {
  return withLease("audits", 30 * 60, async () => {
    const queued = await queueScheduledAudits()
    const ran: number[] = []
    const until = Date.now() + 4 * 60_000
    while (Date.now() < until) {
      const id = await runNextQueuedAudit()
      if (id === null) break
      ran.push(id)
    }
    return { queued, ran }
  })
}

/** Start working on the queue right away (after a manual "Run audit"), without waiting for the next tick. */
export function kickAudits(): void {
  runTick().catch((err) => console.error("[jobs] kick:", err instanceof Error ? err.message : err))
}
