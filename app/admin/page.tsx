"use client"

import { useCallback, useEffect, useState, type FormEvent } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { Globe, Loader2, Plus, Radar } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Delta, ScoreRing } from "@/components/app/score"
import { api, timeAgo } from "@/components/app/api"

interface SiteRow {
  id: number
  name: string
  url: string
  schedule: string
  last_audit_id: number | null
  last_status: string | null
  last_score: number | null
  last_pages: number | null
  last_errors: number | null
  last_warnings: number | null
  last_completed_at: string | null
  prev_score: number | null
}

export default function SitesPage() {
  const router = useRouter()
  const [sites, setSites] = useState<SiteRow[] | null>(null)
  const [url, setUrl] = useState("")
  const [name, setName] = useState("")
  const [busy, setBusy] = useState(false)

  const load = useCallback(() => api<{ sites: SiteRow[] }>("/api/admin/sites").then((d) => setSites(d.sites)).catch((e) => toast.error(e.message)), [])
  useEffect(() => { load() }, [load])

  // Refresh while any audit is queued or running.
  const active = sites?.some((s) => s.last_status === "queued" || s.last_status === "running")
  useEffect(() => {
    if (!active) return
    const t = setInterval(load, 3000)
    return () => clearInterval(t)
  }, [active, load])

  async function addSite(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    try {
      const d = await api<{ site: { id: number } }>("/api/admin/sites", { method: "POST", json: { url, name: name || undefined, audit: true } })
      toast.success("Site added. The first audit has started.")
      router.push(`/admin/sites/${d.site.id}`)
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Sites</h1>
        <p className="text-sm text-muted-foreground">Every site you audit, with its latest score and what changed since the audit before.</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Audit a website</CardTitle>
          <CardDescription>Crawlwise reads robots.txt and the sitemap, crawls the pages and scores each one.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={addSite} className="grid gap-3 md:grid-cols-[1fr_220px_auto] md:items-end">
            <div className="space-y-1.5">
              <Label htmlFor="url">Website URL</Label>
              <Input id="url" placeholder="https://example.com" value={url} onChange={(e) => setUrl(e.target.value)} required />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="name">Name (optional)</Label>
              <Input id="name" placeholder="Marketing site" value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <Button type="submit" disabled={busy}>{busy ? <Loader2 className="animate-spin" /> : <Plus />} Add and audit</Button>
          </form>
        </CardContent>
      </Card>

      {sites === null ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : sites.length === 0 ? (
        <div className="rounded-xl border border-dashed p-12 text-center text-muted-foreground">
          <Radar className="mx-auto mb-3 size-8" />
          No sites yet. Add one above to run your first audit.
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {sites.map((s) => (
            <Link key={s.id} href={`/admin/sites/${s.id}`} className="group">
              <Card className="h-full transition-shadow group-hover:shadow-md">
                <CardContent className="flex items-center gap-4 p-5">
                  <ScoreRing score={s.last_status === "completed" ? s.last_score : null} size={76} />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate font-medium">{s.name}</span>
                      {s.last_status === "completed" && <Delta now={s.last_score} before={s.prev_score} />}
                    </div>
                    <div className="flex items-center gap-1 truncate text-xs text-muted-foreground"><Globe className="size-3" />{new URL(s.url).host}</div>
                    <div className="text-xs text-muted-foreground">
                      {s.last_status === "running" || s.last_status === "queued" ? (
                        <span className="inline-flex items-center gap-1 text-primary"><Loader2 className="size-3 animate-spin" />Auditing… {s.last_pages ?? 0} pages</span>
                      ) : s.last_status === "failed" ? (
                        <span className="text-red-600">Last audit failed</span>
                      ) : s.last_status === "completed" ? (
                        <>{s.last_pages} pages · {s.last_errors} errors · {s.last_warnings} warnings · {timeAgo(s.last_completed_at)}</>
                      ) : (
                        "Not audited yet"
                      )}
                    </div>
                    {s.schedule !== "off" && <div className="text-xs capitalize text-muted-foreground">Re-audits {s.schedule}</div>}
                  </div>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}
