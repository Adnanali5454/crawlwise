// lib/audit/crawler.ts
// Crawls one site (robots.txt, sitemaps, then internal links), analyses every HTML page and
// adds site-wide findings. Pure orchestration: storage is the caller's job (lib/audits.ts, CLI).
import { analyzeHtml, resolveUrl, sameSite } from "./analyze"
import { assertPublicUrl, fetchPage } from "./fetcher"
import { isAllowed, parseRobots, type Robots } from "./robots"
import { collectSitemapUrls } from "./sitemap"
import type { CrawlSummary, PageResult, Severity, SiteIssue } from "./types"

export interface CrawlOptions {
  maxPages?: number
  concurrency?: number
  /** Minimum pause between two requests of one worker, in ms (robots.txt Crawl-delay can raise it). */
  delayMs?: number
  useSitemap?: boolean
  onPage?: (page: PageResult, done: number) => void | Promise<void>
}

const SKIP_EXT = /\.(pdf|jpe?g|png|gif|webp|avif|svg|ico|css|js|mjs|json|xml|txt|zip|gz|mp4|webm|mp3|wav|woff2?|ttf|eot|docx?|xlsx?|pptx?)$/i

// Campaign and click-id parameters never change the page, so they would only make duplicates.
const TRACKING_PARAM = /^(utm_[a-z]+|gclid|fbclid|msclkid|mc_cid|mc_eid|_ga|ref_src)$/i

/** One canonical form per page: no fragment, no default port, no tracking parameters, lower-case host. */
export function normalizeUrl(raw: string): string {
  const u = new URL(raw)
  u.hash = ""
  for (const key of [...u.searchParams.keys()]) if (TRACKING_PARAM.test(key)) u.searchParams.delete(key)
  u.hostname = u.hostname.toLowerCase()
  if ((u.protocol === "https:" && u.port === "443") || (u.protocol === "http:" && u.port === "80")) u.port = ""
  return u.toString()
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

function failedPage(url: string, message: string): PageResult {
  return {
    facts: {
      url, finalUrl: url, status: 0, ms: 0, bytes: 0, contentType: "", redirects: [], title: "", description: "", canonical: null,
      robotsMeta: "", lang: null, h1: [], headings: [], wordCount: 0, avgSentenceWords: 0, longParagraphs: 0, hasLists: false,
      images: [], internalLinks: [], externalLinks: [], og: {}, twitter: {}, jsonLd: { valid: 0, invalid: 0, types: [] },
      hasViewport: false, mixedContent: [], hreflang: [],
    },
    scores: { technical: 0, title: 0, meta: 0, content: 0, readability: 0, images: 0, social: 0, overall: 0 },
    issues: [{ code: "http.unreachable", severity: "error", category: "technical", message: `Could not load the page: ${message}` }],
  }
}

export async function crawlSite(startUrl: string, opts: CrawlOptions = {}): Promise<CrawlSummary> {
  const maxPages = Math.max(1, Math.min(opts.maxPages ?? 200, 10_000))
  const concurrency = Math.max(1, Math.min(opts.concurrency ?? 3, 10))
  const start = normalizeUrl((await assertPublicUrl(startUrl)).toString())
  const origin = new URL(start).origin

  // robots.txt
  let robots: Robots | null = null
  let robotsTxt = false
  try {
    const r = await fetchPage(`${origin}/robots.txt`, { accept: "text/plain,*/*;q=0.5", maxBytes: 500_000 })
    if (r.status === 200 && !/text\/html/i.test(r.contentType)) {
      robots = parseRobots(r.body)
      robotsTxt = true
    }
  } catch {
    /* reported below as a site issue */
  }
  const delayMs = Math.min(10_000, Math.max(opts.delayMs ?? 250, (robots?.crawlDelay ?? 0) * 1000))

  // Sitemaps
  const sitemapPages =
    opts.useSitemap === false
      ? []
      : (await collectSitemapUrls(robots?.sitemaps.length ? robots.sitemaps : [`${origin}/sitemap.xml`], { maxUrls: maxPages * 2 }))
          .map((u) => resolveUrl(u, origin))
          .filter((u): u is string => Boolean(u) && sameSite(u!, start))
          .map(normalizeUrl)
  const inSitemap = new Set(sitemapPages)

  // Crawl
  const queue: string[] = [start, ...sitemapPages]
  const seen = new Set<string>(queue)
  const results = new Map<string, PageResult>()
  const linkedFrom = new Map<string, Set<string>>()
  let skippedByRobots = 0
  const redirected: { url: string; finalUrl: string }[] = []

  const take = (): string | undefined => {
    while (queue.length) {
      const next = queue.shift()!
      const u = new URL(next)
      if (!isAllowed(robots, u.pathname + u.search)) {
        skippedByRobots++
        continue
      }
      return next
    }
    return undefined
  }

  async function worker() {
    for (;;) {
      if (results.size >= maxPages) return
      const url = take()
      if (!url) return
      let page: PageResult
      try {
        const res = await fetchPage(url)
        const isHtml = /html/i.test(res.contentType) || (!res.contentType && /<html/i.test(res.body.slice(0, 2000)))
        if (res.status < 400 && !isHtml) continue // assets reached through links are not pages
        const finalUrl = normalizeUrl(res.finalUrl)
        if (finalUrl !== url) {
          redirected.push({ url, finalUrl })
          // The target is (or will be) crawled under its own URL: do not score the same document twice.
          if (seen.has(finalUrl)) continue
          seen.add(finalUrl)
        }
        page = analyzeHtml(isHtml ? res.body : "", {
          url, finalUrl, status: res.status, ms: res.ms, bytes: res.bytes, contentType: res.contentType, redirects: res.redirects,
        })
      } catch (err) {
        page = failedPage(url, err instanceof Error ? err.message : String(err))
      }
      if (results.size >= maxPages) return
      results.set(url, page)
      for (const link of page.facts.internalLinks) {
        const n = normalizeUrl(link)
        if (!linkedFrom.has(n)) linkedFrom.set(n, new Set())
        linkedFrom.get(n)!.add(url)
        if (!seen.has(n) && sameSite(n, start) && !SKIP_EXT.test(new URL(n).pathname)) {
          seen.add(n)
          queue.push(n)
        }
      }
      await opts.onPage?.(page, results.size)
      await sleep(delayMs)
    }
  }
  // Start one worker first so the queue fills from the home page, then the rest.
  await Promise.all(Array.from({ length: concurrency }, (_, i) => sleep(i * 200).then(worker)))

  const pages = [...results.values()]
  const siteIssues = siteFindings(pages, { robotsTxt, sitemapCount: sitemapPages.length, inSitemap, linkedFrom, start, redirected })
  const counts: Record<Severity, number> = { error: 0, warning: 0, info: 0 }
  for (const p of pages) for (const i of p.issues) counts[i.severity]++
  for (const i of siteIssues) counts[i.severity]++
  const avgScore = pages.length ? Math.round(pages.reduce((s, p) => s + p.scores.overall, 0) / pages.length) : 0
  return { startUrl: start, pages, siteIssues, robotsTxt, sitemapUrls: sitemapPages.length, skippedByRobots, avgScore, counts }
}

const CAP = 50

/** Findings that only make sense across pages. Exported for tests. */
export function siteFindings(
  pages: PageResult[],
  ctx: { robotsTxt: boolean; sitemapCount: number; inSitemap: Set<string>; linkedFrom: Map<string, Set<string>>; start: string; redirected?: { url: string; finalUrl: string }[] },
): SiteIssue[] {
  const out: SiteIssue[] = []
  const ok = pages.filter((p) => p.facts.status > 0 && p.facts.status < 400)

  if (!ctx.robotsTxt) out.push({ code: "site.no_robots", severity: "info", category: "technical", message: "No robots.txt found.", urls: [] })
  if (ctx.sitemapCount === 0) {
    out.push({ code: "site.no_sitemap", severity: "warning", category: "technical", message: "No sitemap found (robots.txt Sitemap line or /sitemap.xml).", urls: [] })
  }

  const dupes = (key: (p: PageResult) => string, code: string, label: string) => {
    const groups = new Map<string, string[]>()
    for (const p of ok) {
      if (/noindex/.test(p.facts.robotsMeta)) continue
      const k = key(p).toLowerCase()
      if (!k) continue
      groups.set(k, [...(groups.get(k) || []), p.facts.finalUrl])
    }
    for (const [value, urls] of groups) {
      const unique = [...new Set(urls)]
      if (unique.length > 1) {
        out.push({ code, severity: "warning", category: code.startsWith("site.duplicate_title") ? "title" : "meta", message: `${unique.length} pages share the ${label} "${value.length > 80 ? value.slice(0, 77).trimEnd() + "…" : value}".`, urls: unique.slice(0, CAP) })
      }
    }
  }
  dupes((p) => p.facts.title, "site.duplicate_title", "title")
  dupes((p) => p.facts.description, "site.duplicate_description", "meta description")

  // Broken internal links: links to crawled pages that failed.
  const broken = pages.filter((p) => p.facts.status === 0 || p.facts.status >= 400)
  for (const b of broken) {
    const sources = [...(ctx.linkedFrom.get(normalizeSafe(b.facts.url)) || [])]
    if (sources.length) {
      out.push({ code: "site.broken_link", severity: "error", category: "links", message: `${sources.length} page(s) link to ${b.facts.url}, which returns ${b.facts.status || "no response"}.`, urls: sources.slice(0, CAP) })
    }
  }

  // Orphans: in the sitemap, crawled, but no crawled page links to them.
  const orphans = ok.filter((p) => ctx.inSitemap.has(normalizeSafe(p.facts.url)) && !ctx.linkedFrom.has(normalizeSafe(p.facts.url)) && normalizeSafe(p.facts.url) !== ctx.start)
  if (orphans.length) {
    out.push({ code: "site.orphan_pages", severity: "warning", category: "links", message: `${orphans.length} page(s) are in the sitemap but no crawled page links to them.`, urls: orphans.map((p) => p.facts.url).slice(0, CAP) })
  }

  // Indexable pages missing from the sitemap.
  if (ctx.sitemapCount > 0) {
    const missing = ok.filter((p) => !ctx.inSitemap.has(normalizeSafe(p.facts.finalUrl)) && !ctx.inSitemap.has(normalizeSafe(p.facts.url)) && !/noindex/.test(p.facts.robotsMeta))
    if (missing.length) {
      out.push({ code: "site.not_in_sitemap", severity: "info", category: "technical", message: `${missing.length} indexable page(s) are not listed in the sitemap.`, urls: missing.map((p) => p.facts.finalUrl).slice(0, CAP) })
    }
  }

  // Sitemap entries that do not load.
  const badSitemap = new Set(
    pages.filter((p) => ctx.inSitemap.has(normalizeSafe(p.facts.url)) && (p.facts.status === 0 || p.facts.status >= 300 || p.facts.redirects.length > 0)).map((p) => p.facts.url),
  )
  for (const r of ctx.redirected ?? []) if (ctx.inSitemap.has(normalizeSafe(r.url))) badSitemap.add(r.url)
  if (badSitemap.size) {
    out.push({ code: "site.sitemap_bad_entries", severity: "warning", category: "technical", message: `${badSitemap.size} sitemap URL(s) redirect or fail. List final URLs only.`, urls: [...badSitemap].slice(0, CAP) })
  }
  return out
}

function normalizeSafe(u: string): string {
  try {
    return normalizeUrl(u)
  } catch {
    return u
  }
}
