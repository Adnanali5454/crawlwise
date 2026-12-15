"use client"

import { use, useCallback, useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { toast } from "sonner"
import { ArrowLeft, ChevronDown, ChevronRight, Download, ExternalLink, Search } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Delta, ScoreBar, ScoreRing, SeverityPill, scoreTone } from "@/components/app/score"
import { api, formatBytes } from "@/components/app/api"
import { adviceFor } from "@/lib/audit/advice"

type Issue = { code: string; severity: string; category: string; message: string }
type TopIssue = Issue & { pages: number }
type SiteIssue = Issue & { urls: string[] }
interface Audit {
  id: number
  site_id: number
  site_name: string
  site_url: string
  status: string
  pages_crawled: number
  avg_score: number | null
  errors: number
  warnings: number
  notices: number
  error: string | null
  created_at: string
  completed_at: string | null
  summary: {
    categories?: Record<string, number>
    topIssues?: TopIssue[]
    robotsTxt?: boolean
    sitemapUrls?: number
    skippedByRobots?: number
    statusCounts?: Record<string, number>
  }
  site_issues: SiteIssue[]
}
interface Previous { id: number; avg_score: number | null; errors: number; warnings: number; categories: Record<string, number> | null }
interface PageRow { url: string; final_url: string; status: number; ms: number; bytes: number; title: string | null; word_count: number; overall: number; scores: Record<string, number>; issues: Issue[] }

const CATEGORY_ORDER = ["technical", "title", "meta", "content", "readability", "images", "social"]

export default function AuditPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  const [audit, setAudit] = useState<Audit | null>(null)
  const [previous, setPrevious] = useState<Previous | null>(null)
  const [openIssue, setOpenIssue] = useState<string | null>(null)

  const [filters, setFilters] = useState({ q: "", issue: "", severity: "all", status: "all", sort: "score" })
  const [pageNo, setPageNo] = useState(1)
  const [pages, setPages] = useState<{ rows: PageRow[]; total: number } | null>(null)
  const [detail, setDetail] = useState<any | null>(null)

  useEffect(() => {
    api<{ audit: Audit; previous: Previous | null }>(`/api/admin/audits/${id}`)
      .then((d) => { setAudit(d.audit); setPrevious(d.previous) })
      .catch((e) => toast.error(e.message))
  }, [id])

  const query = useMemo(() => {
    const p = new URLSearchParams()
    if (filters.q) p.set("q", filters.q)
    if (filters.issue) p.set("issue", filters.issue)
    if (filters.severity !== "all") p.set("severity", filters.severity)
    if (filters.status !== "all") p.set("status", filters.status)
    p.set("sort", filters.sort)
    return p
  }, [filters])

  const loadPages = useCallback(() => {
    const p = new URLSearchParams(query)
    p.set("page", String(pageNo))
    p.set("limit", "50")
    api<{ pages: PageRow[]; total: number }>(`/api/admin/audits/${id}/pages?${p}`)
      .then((d) => setPages({ rows: d.pages, total: d.total }))
      .catch((e) => toast.error(e.message))
  }, [id, query, pageNo])
  useEffect(() => { const t = setTimeout(loadPages, 200); return () => clearTimeout(t) }, [loadPages])

  function filterBy(patch: Partial<typeof filters>) {
    setFilters((f) => ({ ...f, ...patch }))
    setPageNo(1)
  }

  async function openPage(url: string) {
    try {
      const d = await api<{ page: any }>(`/api/admin/audits/${id}/pages?url=${encodeURIComponent(url)}`)
      setDetail(d.page)
    } catch (e) {
      toast.error((e as Error).message)
    }
  }

  if (!audit) return <p className="text-sm text-muted-foreground">Loading…</p>
  const s = audit.summary ?? {}
  const pagesTotal = pages?.total ?? 0
  const lastPage = Math.max(1, Math.ceil(pagesTotal / 50))

  return (
    <div className="space-y-6">
      <Link href={`/admin/sites/${audit.site_id}`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" />{audit.site_name}</Link>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Audit report</h1>
          <p className="text-sm text-muted-foreground">{audit.site_url} · {new Date(audit.created_at).toLocaleString()}</p>
        </div>
        <Button variant="outline" asChild><a href={`/api/admin/audits/${id}/export?${query}`}><Download />Export CSV</a></Button>
      </div>

      {audit.status !== "completed" && (
        <Card><CardContent className="p-6 text-sm">This audit is <b>{audit.status}</b>.{audit.error && <> Error: {audit.error}</>}</CardContent></Card>
      )}

      <div className="grid gap-4 md:grid-cols-[auto_1fr]">
        <Card>
          <CardContent className="flex h-full flex-col items-center justify-center gap-2 p-6">
            <ScoreRing score={audit.avg_score} size={140} />
            <div className="text-sm text-muted-foreground">Overall score <Delta now={audit.avg_score} before={previous?.avg_score} /></div>
          </CardContent>
        </Card>
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <Stat label="Pages crawled" value={audit.pages_crawled} />
          <Stat label="Errors" value={audit.errors} before={previous?.errors} tone="text-red-600" lowerIsBetter />
          <Stat label="Warnings" value={audit.warnings} before={previous?.warnings} tone="text-amber-600" lowerIsBetter />
          <Stat label="Notices" value={audit.notices} tone="text-sky-600" />
          <Card className="col-span-2 lg:col-span-4">
            <CardContent className="flex flex-wrap gap-x-6 gap-y-1 p-4 text-sm text-muted-foreground">
              <span>robots.txt: <b className="text-foreground">{s.robotsTxt ? "found" : "missing"}</b></span>
              <span>Sitemap URLs: <b className="text-foreground">{s.sitemapUrls ?? 0}</b></span>
              <span>Blocked by robots.txt: <b className="text-foreground">{s.skippedByRobots ?? 0}</b></span>
              {Object.entries(s.statusCounts ?? {}).map(([k, v]) => <span key={k}>{k}: <b className="text-foreground">{v}</b></span>)}
            </CardContent>
          </Card>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_1.4fr]">
        <Card>
          <CardHeader><CardTitle className="text-base">Scores by category</CardTitle><CardDescription>Average across all pages{previous ? ", with the change since the previous audit" : ""}.</CardDescription></CardHeader>
          <CardContent className="space-y-4">
            {CATEGORY_ORDER.filter((k) => s.categories?.[k] !== undefined).map((k) => (
              <ScoreBar key={k} label={k} score={s.categories![k]} previous={previous?.categories?.[k]} />
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-base">Site-wide findings</CardTitle><CardDescription>Problems that only show up across the whole site.</CardDescription></CardHeader>
          <CardContent className="space-y-2">
            {audit.site_issues.length === 0 ? <p className="text-sm text-muted-foreground">Nothing found. Nice.</p> : audit.site_issues.map((i) => (
              <div key={i.code} className="rounded-lg border">
                <button className="flex w-full items-start gap-3 p-3 text-left" onClick={() => setOpenIssue(openIssue === i.code ? null : i.code)}>
                  {openIssue === i.code ? <ChevronDown className="mt-0.5 size-4 shrink-0" /> : <ChevronRight className="mt-0.5 size-4 shrink-0" />}
                  <div className="flex-1 space-y-1">
                    <div className="flex items-center gap-2"><SeverityPill severity={i.severity} /><span className="text-sm font-medium">{i.message}</span></div>
                    {adviceFor(i.code) && <p className="text-xs text-muted-foreground">{adviceFor(i.code)}</p>}
                  </div>
                </button>
                {openIssue === i.code && i.urls.length > 0 && (
                  <ul className="max-h-56 space-y-1 overflow-y-auto border-t p-3 text-xs">
                    {i.urls.map((u) => <li key={u} className="truncate font-mono"><a href={u} target="_blank" rel="noreferrer" className="hover:underline">{u}</a></li>)}
                  </ul>
                )}
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader><CardTitle className="text-base">Most common issues</CardTitle><CardDescription>Click an issue to list the pages that have it.</CardDescription></CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader><TableRow><TableHead>Severity</TableHead><TableHead>Issue</TableHead><TableHead className="hidden md:table-cell">How to fix</TableHead><TableHead className="text-right">Pages</TableHead></TableRow></TableHeader>
            <TableBody>
              {(s.topIssues ?? []).map((i) => (
                <TableRow key={i.code} className="cursor-pointer" onClick={() => { filterBy({ issue: i.code }); document.getElementById("pages")?.scrollIntoView({ behavior: "smooth" }) }}>
                  <TableCell><SeverityPill severity={i.severity} /></TableCell>
                  <TableCell><div className="font-medium">{i.message}</div><div className="font-mono text-xs text-muted-foreground">{i.code}</div></TableCell>
                  <TableCell className="hidden max-w-md text-xs text-muted-foreground md:table-cell">{adviceFor(i.code)}</TableCell>
                  <TableCell className="text-right tabular-nums">{i.pages}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card id="pages">
        <CardHeader>
          <CardTitle className="text-base">Pages</CardTitle>
          <div className="grid gap-2 pt-2 md:grid-cols-[1fr_150px_150px_160px]">
            <div className="relative">
              <Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
              <Input className="pl-8" placeholder="Filter by URL or title" value={filters.q} onChange={(e) => filterBy({ q: e.target.value })} />
            </div>
            <Select value={filters.severity} onValueChange={(v) => filterBy({ severity: v })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="all">Any severity</SelectItem><SelectItem value="error">Has errors</SelectItem><SelectItem value="warning">Has warnings</SelectItem><SelectItem value="info">Has notices</SelectItem></SelectContent>
            </Select>
            <Select value={filters.status} onValueChange={(v) => filterBy({ status: v })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="all">Any status</SelectItem><SelectItem value="ok">2xx</SelectItem><SelectItem value="redirect">Redirected</SelectItem><SelectItem value="error">Errors</SelectItem></SelectContent>
            </Select>
            <Select value={filters.sort} onValueChange={(v) => filterBy({ sort: v })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="score">Lowest score</SelectItem><SelectItem value="-score">Highest score</SelectItem><SelectItem value="slow">Slowest</SelectItem><SelectItem value="heavy">Largest</SelectItem><SelectItem value="words">Fewest words</SelectItem><SelectItem value="url">URL</SelectItem></SelectContent>
            </Select>
          </div>
          {filters.issue && (
            <div className="pt-2 text-sm">Showing pages with <code className="rounded bg-muted px-1">{filters.issue}</code> <button className="ml-2 text-primary hover:underline" onClick={() => filterBy({ issue: "" })}>clear</button></div>
          )}
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader><TableRow><TableHead>Page</TableHead><TableHead className="text-right">Score</TableHead><TableHead className="hidden text-right sm:table-cell">Status</TableHead><TableHead className="hidden text-right md:table-cell">Time</TableHead><TableHead className="hidden text-right md:table-cell">Words</TableHead><TableHead className="text-right">Issues</TableHead></TableRow></TableHeader>
            <TableBody>
              {pages?.rows.map((p) => (
                <TableRow key={p.url} className="cursor-pointer" onClick={() => openPage(p.url)}>
                  <TableCell className="max-w-[28rem]"><div className="truncate font-medium">{p.title || "(no title)"}</div><div className="truncate font-mono text-xs text-muted-foreground">{p.url}</div></TableCell>
                  <TableCell className={`text-right font-semibold tabular-nums ${scoreTone(p.overall)}`}>{p.overall}</TableCell>
                  <TableCell className="hidden text-right tabular-nums sm:table-cell">{p.status || "–"}</TableCell>
                  <TableCell className="hidden text-right tabular-nums md:table-cell">{p.ms} ms</TableCell>
                  <TableCell className="hidden text-right tabular-nums md:table-cell">{p.word_count}</TableCell>
                  <TableCell className="text-right tabular-nums">{p.issues.length}</TableCell>
                </TableRow>
              ))}
              {pages && pages.rows.length === 0 && <TableRow><TableCell colSpan={6} className="p-6 text-center text-sm text-muted-foreground">No pages match.</TableCell></TableRow>}
            </TableBody>
          </Table>
          <div className="flex items-center justify-between border-t p-3 text-sm text-muted-foreground">
            <span>{pagesTotal} pages</span>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" disabled={pageNo <= 1} onClick={() => setPageNo(pageNo - 1)}>Previous</Button>
              <span>{pageNo} / {lastPage}</span>
              <Button variant="outline" size="sm" disabled={pageNo >= lastPage} onClick={() => setPageNo(pageNo + 1)}>Next</Button>
            </div>
          </div>
        </CardContent>
      </Card>

      <Dialog open={!!detail} onOpenChange={(o) => !o && setDetail(null)}>
        <DialogContent className="max-h-[calc(100vh-4rem)] max-w-2xl overflow-y-auto">
          {detail && <PageDetail page={detail} />}
        </DialogContent>
      </Dialog>
    </div>
  )
}

function Stat({ label, value, before, tone, lowerIsBetter }: { label: string; value: number; before?: number | null; tone?: string; lowerIsBetter?: boolean }) {
  const d = before === null || before === undefined ? 0 : value - before
  return (
    <Card>
      <CardContent className="p-4">
        <div className="text-xs text-muted-foreground">{label}</div>
        <div className={`text-2xl font-semibold tabular-nums ${tone ?? ""}`}>{value}</div>
        {d !== 0 && <div className={`text-xs ${(d < 0) === !!lowerIsBetter ? "text-emerald-600" : "text-red-600"}`}>{d > 0 ? `+${d}` : d} since last audit</div>}
      </CardContent>
    </Card>
  )
}

function PageDetail({ page }: { page: any }) {
  const f = page.facts ?? {}
  const issues: Issue[] = page.issues ?? []
  return (
    <>
      <DialogHeader>
        <DialogTitle className="pr-6 text-base">{page.title || "(no title)"}</DialogTitle>
        <a href={page.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 break-all font-mono text-xs text-muted-foreground hover:underline">{page.url}<ExternalLink className="size-3 shrink-0" /></a>
      </DialogHeader>
      <div className="flex items-center gap-6">
        <ScoreRing score={page.overall} size={84} />
        <div className="grid flex-1 grid-cols-2 gap-x-6 gap-y-1 text-sm">
          <span className="text-muted-foreground">Status</span><span>{page.status || "failed"}{page.final_url !== page.url && " (redirected)"}</span>
          <span className="text-muted-foreground">Response</span><span>{page.ms} ms · {formatBytes(page.bytes)}</span>
          <span className="text-muted-foreground">Words</span><span>{page.word_count}</span>
          <span className="text-muted-foreground">Links</span><span>{f.internalLinkCount ?? 0} internal · {f.externalLinkCount ?? 0} external</span>
          <span className="text-muted-foreground">Images</span><span>{f.imageCount ?? 0} ({(f.imagesWithoutAlt ?? []).length} without alt)</span>
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {CATEGORY_ORDER.map((k) => <ScoreBar key={k} label={k} score={page.scores?.[k] ?? 0} />)}
      </div>
      <div className="space-y-2">
        <h3 className="text-sm font-semibold">Issues ({issues.length})</h3>
        {issues.length === 0 && <p className="text-sm text-muted-foreground">No issues on this page.</p>}
        {issues.map((i) => (
          <div key={i.code} className="rounded-lg border p-3">
            <div className="flex items-center gap-2"><SeverityPill severity={i.severity} /><span className="text-sm">{i.message}</span></div>
            {adviceFor(i.code) && <p className="mt-1 text-xs text-muted-foreground">{adviceFor(i.code)}</p>}
          </div>
        ))}
      </div>
      <details className="text-sm">
        <summary className="cursor-pointer text-muted-foreground">Page facts</summary>
        <dl className="mt-2 grid grid-cols-[140px_1fr] gap-x-3 gap-y-1 text-xs">
          <dt className="text-muted-foreground">Description</dt><dd>{page.description || "–"}</dd>
          <dt className="text-muted-foreground">Canonical</dt><dd className="break-all">{f.canonical || "–"}</dd>
          <dt className="text-muted-foreground">H1</dt><dd>{(f.h1 ?? []).join(" | ") || "–"}</dd>
          <dt className="text-muted-foreground">Language</dt><dd>{f.lang || "–"}</dd>
          <dt className="text-muted-foreground">Robots meta</dt><dd>{f.robotsMeta || "–"}</dd>
          <dt className="text-muted-foreground">Structured data</dt><dd>{(f.jsonLd?.types ?? []).join(", ") || "none"}</dd>
          <dt className="text-muted-foreground">Open Graph</dt><dd>{Object.keys(f.og ?? {}).join(", ") || "none"}</dd>
          <dt className="text-muted-foreground">Redirects</dt><dd className="break-all">{(f.redirects ?? []).join(" → ") || "none"}</dd>
          {(f.imagesWithoutAlt ?? []).length > 0 && <><dt className="text-muted-foreground">Images without alt</dt><dd className="break-all">{f.imagesWithoutAlt.join(", ")}</dd></>}
        </dl>
      </details>
    </>
  )
}
