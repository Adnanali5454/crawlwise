// lib/report.ts
// Plain HTML email summary of a finished audit, sent to the site's notify_email when SMTP is configured.
import { sql } from "@/lib/db"
import { isMailConfigured, sendMail } from "@/lib/mailer"

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")
const appUrl = () => (process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(/\/$/, "")

export function scoreColor(score: number): string {
  return score >= 90 ? "#16a34a" : score >= 70 ? "#ca8a04" : score >= 50 ? "#ea580c" : "#dc2626"
}

export async function sendAuditReport(auditId: number): Promise<boolean> {
  const [a] = await sql`
    SELECT a.*, s.name AS site_name, s.url AS site_url, s.notify_email
    FROM audits a JOIN sites s ON s.id = a.site_id WHERE a.id = ${auditId}
  `
  if (!a || a.status !== "completed" || !a.notify_email || !isMailConfigured()) return false
  const [prev] = await sql`
    SELECT avg_score FROM audits WHERE site_id = ${a.site_id} AND status = 'completed' AND id < ${auditId} ORDER BY id DESC LIMIT 1
  `
  const delta = prev?.avg_score != null ? a.avg_score - prev.avg_score : null
  const worst = await sql`SELECT final_url, overall FROM audit_pages WHERE audit_id = ${auditId} ORDER BY overall ASC LIMIT 5`
  const top = (a.summary?.topIssues || []).slice(0, 8) as { message: string; pages: number; severity: string }[]

  const html = `<!DOCTYPE html><html><body style="margin:0;background:#f4f4f5;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#111827;">
<div style="max-width:600px;margin:0 auto;padding:24px;">
  <div style="background:#fff;border-radius:12px;padding:28px;">
    <p style="margin:0;color:#6b7280;font-size:13px;">SEO audit</p>
    <h1 style="margin:4px 0 16px;font-size:22px;">${esc(a.site_name)}</h1>
    <p style="margin:0 0 20px;font-size:44px;font-weight:700;color:${scoreColor(a.avg_score)};">${a.avg_score}<span style="font-size:18px;color:#9ca3af;">/100</span>
      ${delta !== null ? `<span style="font-size:15px;color:${delta >= 0 ? "#16a34a" : "#dc2626"};margin-left:8px;">${delta >= 0 ? "+" : ""}${delta} since last audit</span>` : ""}</p>
    <p style="margin:0 0 20px;font-size:14px;color:#4b5563;">${a.pages_crawled} pages crawled · ${a.errors} errors · ${a.warnings} warnings · ${a.notices} notices</p>
    ${top.length ? `<h2 style="font-size:15px;margin:0 0 8px;">Most common issues</h2><ul style="padding-left:18px;margin:0 0 20px;font-size:14px;line-height:1.6;">${top
      .map((i) => `<li><strong>${i.pages} page${i.pages === 1 ? "" : "s"}:</strong> ${esc(i.message)}</li>`)
      .join("")}</ul>` : ""}
    ${worst.length ? `<h2 style="font-size:15px;margin:0 0 8px;">Lowest scoring pages</h2><ul style="padding-left:18px;margin:0 0 20px;font-size:14px;line-height:1.6;">${worst
      .map((p: any) => `<li><span style="color:${scoreColor(p.overall)};font-weight:600;">${p.overall}</span> ${esc(p.final_url)}</li>`)
      .join("")}</ul>` : ""}
    <a href="${esc(`${appUrl()}/admin/audits/${auditId}`)}" style="display:inline-block;background:#111827;color:#fff;text-decoration:none;padding:12px 22px;border-radius:8px;font-size:14px;font-weight:600;">Open the full report</a>
  </div>
</div></body></html>`

  await sendMail({
    to: a.notify_email,
    subject: `SEO audit: ${a.site_name} scored ${a.avg_score}/100${delta !== null && delta !== 0 ? ` (${delta > 0 ? "+" : ""}${delta})` : ""}`,
    html,
    text: `${a.site_name}: ${a.avg_score}/100, ${a.pages_crawled} pages, ${a.errors} errors, ${a.warnings} warnings.\n${appUrl()}/admin/audits/${auditId}`,
  })
  return true
}
