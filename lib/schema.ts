import { sql } from "@/lib/db"

/** Idempotent schema. Every statement must be safe to run on every boot. */
export async function initializeSchema(): Promise<void> {
  await sql`
    CREATE TABLE IF NOT EXISTS sites (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      url TEXT NOT NULL,
      max_pages INTEGER NOT NULL DEFAULT 200 CHECK (max_pages BETWEEN 1 AND 10000),
      schedule TEXT NOT NULL DEFAULT 'off' CHECK (schedule IN ('off', 'daily', 'weekly', 'monthly')),
      notify_email TEXT,
      public_badge BOOLEAN NOT NULL DEFAULT false,
      badge_token TEXT NOT NULL DEFAULT substr(md5(random()::text || clock_timestamp()::text), 1, 24),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `
  await sql`
    CREATE TABLE IF NOT EXISTS audits (
      id SERIAL PRIMARY KEY,
      site_id INTEGER NOT NULL REFERENCES sites(id) ON DELETE CASCADE,
      status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'completed', 'failed')),
      trigger TEXT NOT NULL DEFAULT 'manual',
      pages_crawled INTEGER NOT NULL DEFAULT 0,
      avg_score INTEGER,
      errors INTEGER NOT NULL DEFAULT 0,
      warnings INTEGER NOT NULL DEFAULT 0,
      notices INTEGER NOT NULL DEFAULT 0,
      summary JSONB NOT NULL DEFAULT '{}'::jsonb,
      site_issues JSONB NOT NULL DEFAULT '[]'::jsonb,
      error TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      started_at TIMESTAMPTZ,
      heartbeat_at TIMESTAMPTZ,
      completed_at TIMESTAMPTZ
    )
  `
  await sql`CREATE INDEX IF NOT EXISTS audits_site_idx ON audits (site_id, created_at DESC)`
  await sql`CREATE INDEX IF NOT EXISTS audits_status_idx ON audits (status, created_at)`
  await sql`
    CREATE TABLE IF NOT EXISTS audit_pages (
      id SERIAL PRIMARY KEY,
      audit_id INTEGER NOT NULL REFERENCES audits(id) ON DELETE CASCADE,
      url TEXT NOT NULL,
      final_url TEXT NOT NULL,
      status INTEGER NOT NULL,
      ms INTEGER NOT NULL DEFAULT 0,
      bytes INTEGER NOT NULL DEFAULT 0,
      title TEXT,
      description TEXT,
      word_count INTEGER NOT NULL DEFAULT 0,
      overall INTEGER NOT NULL,
      scores JSONB NOT NULL,
      issues JSONB NOT NULL DEFAULT '[]'::jsonb,
      facts JSONB NOT NULL DEFAULT '{}'::jsonb,
      UNIQUE (audit_id, url)
    )
  `
  await sql`CREATE INDEX IF NOT EXISTS audit_pages_audit_idx ON audit_pages (audit_id, overall)`
  await sql`
    CREATE TABLE IF NOT EXISTS job_leases (
      name TEXT PRIMARY KEY,
      holder TEXT NOT NULL,
      expires_at TIMESTAMPTZ NOT NULL
    )
  `
}
