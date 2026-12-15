"use client"

import { use, useCallback, useEffect, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { ArrowLeft, Copy, ExternalLink, Loader2, Play, Save, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Delta, ScoreRing, Sparkline, scoreTone } from "@/components/app/score"
import { api, timeAgo } from "@/components/app/api"

interface Site {
  id: number
  name: string
  url: string
  max_pages: number
  schedule: string
  notify_email: string | null
  public_badge: boolean
  badge_token: string
}
interface AuditRow {
  id: number
  status: string
  trigger: string
  pages_crawled: number
  avg_score: number | null
  errors: number
  warnings: number
  notices: number
  error: string | null
  created_at: string
  completed_at: string | null
}

export default function SitePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  const router = useRouter()
  const [site, setSite] = useState<Site | null>(null)
  const [form, setForm] = useState<Site | null>(null)
  const [audits, setAudits] = useState<AuditRow[]>([])
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    try {
      const d = await api<{ site: Site; audits: AuditRow[] }>(`/api/admin/sites/${id}`)
      setSite(d.site)
      setForm((f) => f ?? d.site)
      setAudits(d.audits)
    } catch (e) {
      toast.error((e as Error).message)
    }
  }, [id])
  useEffect(() => { load() }, [load])

  const running = audits.find((a) => a.status === "queued" || a.status === "running")
  useEffect(() => {
    if (!running) return
    const t = setInterval(load, 3000)
    return () => clearInterval(t)
  }, [running, load])

  async function runAudit() {
    try {
      const r = await api<{ id: number; existing: boolean }>(`/api/admin/sites/${id}/audits`, { method: "POST" })
      toast.success(r.existing ? "An audit is already in progress." : "Audit started.")
      load()
    } catch (e) {
      toast.error((e as Error).message)
    }
  }

  async function save() {
    if (!form) return
    setSaving(true)
    try {
      const d = await api<{ site: Site }>(`/api/admin/sites/${id}`, {
        method: "PATCH",
        json: { name: form.name, url: form.url, max_pages: Number(form.max_pages), schedule: form.schedule, notify_email: form.notify_email ?? "", public_badge: form.public_badge },
      })
      setSite(d.site)
      setForm(d.site)
      toast.success("Saved")
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setSaving(false)
    }
  }

  async function remove() {
    if (!window.confirm(`Delete ${site?.name} and all of its audits?`)) return
    try {
      await api(`/api/admin/sites/${id}`, { method: "DELETE" })
      router.replace("/admin")
    } catch (e) {
      toast.error((e as Error).message)
    }
  }

  if (!site || !form) return <p className="text-sm text-muted-foreground">Loading…</p>

  const completed = audits.filter((a) => a.status === "completed")
  const latest = completed[0]
  const trend = completed.slice(0, 20).reverse().map((a) => a.avg_score ?? 0)
  const origin = typeof window !== "undefined" ? window.location.origin : ""
  const badgeUrl = `${origin}/api/badge/${site.badge_token}`

  return (
    <div className="space-y-6">
      <Link href="/admin" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" />All sites</Link>

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-5">
          <ScoreRing score={latest?.avg_score ?? null} size={96} />
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">{site.name}</h1>
            <a href={site.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:underline">
              {site.url}<ExternalLink className="size-3" />
            </a>
            <div className="mt-1 flex items-center gap-3 text-sm">
              {latest && <Delta now={latest.avg_score} before={completed[1]?.avg_score} />}
              <Sparkline values={trend} />
            </div>
          </div>
        </div>
        <div className="flex gap-2">
          {latest && <Button variant="outline" asChild><Link href={`/admin/audits/${latest.id}`}>Latest report</Link></Button>}
          <Button onClick={runAudit} disabled={!!running}>{running ? <Loader2 className="animate-spin" /> : <Play />}{running ? `Auditing… ${running.pages_crawled} pages` : "Run audit"}</Button>
        </div>
      </div>

      <Card>
        <CardHeader><CardTitle className="text-base">Audit history</CardTitle></CardHeader>
        <CardContent className="p-0">
          {audits.length === 0 ? (
            <p className="p-6 text-sm text-muted-foreground">No audits yet.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow><TableHead>Started</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Score</TableHead><TableHead className="text-right">Pages</TableHead><TableHead className="text-right">Errors</TableHead><TableHead className="text-right">Warnings</TableHead><TableHead>Trigger</TableHead></TableRow>
              </TableHeader>
              <TableBody>
                {audits.map((a) => (
                  <TableRow key={a.id} className="cursor-pointer" onClick={() => a.status === "completed" && router.push(`/admin/audits/${a.id}`)}>
                    <TableCell>{new Date(a.created_at).toLocaleString()}</TableCell>
                    <TableCell className="capitalize">{a.status === "failed" ? <span className="text-red-600" title={a.error ?? ""}>failed</span> : a.status}</TableCell>
                    <TableCell className={`text-right font-medium tabular-nums ${scoreTone(a.avg_score)}`}>{a.avg_score ?? "–"}</TableCell>
                    <TableCell className="text-right tabular-nums">{a.pages_crawled}</TableCell>
                    <TableCell className="text-right tabular-nums">{a.errors}</TableCell>
                    <TableCell className="text-right tabular-nums">{a.warnings}</TableCell>
                    <TableCell className="capitalize text-muted-foreground">{a.trigger}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Settings</CardTitle>
            <CardDescription>Changes apply to the next audit.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5"><Label>Name</Label><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
              <div className="space-y-1.5"><Label>Start URL</Label><Input value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} /></div>
              <div className="space-y-1.5"><Label>Max pages per audit</Label><Input type="number" min={1} value={form.max_pages} onChange={(e) => setForm({ ...form, max_pages: Number(e.target.value) })} /></div>
              <div className="space-y-1.5">
                <Label>Re-audit automatically</Label>
                <Select value={form.schedule} onValueChange={(v) => setForm({ ...form, schedule: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="off">Off</SelectItem><SelectItem value="daily">Daily</SelectItem>
                    <SelectItem value="weekly">Weekly</SelectItem><SelectItem value="monthly">Monthly</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Email the report to</Label>
              <Input type="email" placeholder="you@example.com" value={form.notify_email ?? ""} onChange={(e) => setForm({ ...form, notify_email: e.target.value })} />
              <p className="text-xs text-muted-foreground">Sent after every completed audit when SMTP is configured.</p>
            </div>
            <div className="flex gap-2">
              <Button onClick={save} disabled={saving}>{saving ? <Loader2 className="animate-spin" /> : <Save />}Save</Button>
              <Button variant="ghost" className="text-red-600 hover:text-red-700" onClick={remove}><Trash2 />Delete site</Button>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Public score badge</CardTitle>
            <CardDescription>An SVG badge with the latest score, for a README or a status page.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between rounded-lg border p-3">
              <div>
                <div className="text-sm font-medium">Publish the badge</div>
                <div className="text-xs text-muted-foreground">Turning it off also changes the badge link.</div>
              </div>
              <Switch checked={form.public_badge} onCheckedChange={(v) => setForm({ ...form, public_badge: v })} />
            </div>
            {site.public_badge && (
              <div className="space-y-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/api/badge/${site.badge_token}`} alt="SEO score badge" />
                <div className="flex gap-2">
                  <Input readOnly value={`![SEO score](${badgeUrl})`} className="font-mono text-xs" />
                  <Button variant="outline" size="icon" onClick={() => { navigator.clipboard.writeText(`![SEO score](${badgeUrl})`); toast.success("Copied") }}><Copy /></Button>
                </div>
              </div>
            )}
            <p className="text-xs text-muted-foreground">Last audited {timeAgo(latest?.completed_at)}.</p>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
