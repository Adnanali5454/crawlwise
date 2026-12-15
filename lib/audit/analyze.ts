// lib/audit/analyze.ts
// Pure page analysis: HTML in, facts + scores + issues out. No network, no database, fully unit-tested.
import { parse, type HTMLElement } from "node-html-parser"
import type { Issue, PageFacts, PageResult, ScoreKey } from "./types"

export const WEIGHTS: Record<ScoreKey, number> = {
  technical: 0.2,
  title: 0.15,
  meta: 0.15,
  content: 0.2,
  readability: 0.1,
  images: 0.1,
  social: 0.1,
}

export const LIMITS = {
  titleMin: 30,
  titleMax: 60,
  descMin: 120,
  descMax: 160,
  thinWords: 300,
  shortWords: 600,
  slowMs: 1500,
  heavyBytes: 2_000_000,
  longSentence: 25,
  longParagraphWords: 120,
  maxLinks: 300,
}

const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)))
const squash = (s: string) => s.replace(/\s+/g, " ").trim()

/** Resolve an href against the page URL; returns null for non-http(s) or invalid values. */
export function resolveUrl(href: string | undefined | null, base: string): string | null {
  if (!href) return null
  const h = href.trim()
  if (!h || h.startsWith("#") || /^(javascript|mailto|tel|data):/i.test(h)) return null
  try {
    const u = new URL(h, base)
    if (u.protocol !== "http:" && u.protocol !== "https:") return null
    u.hash = ""
    return u.toString()
  } catch {
    return null
  }
}

/** Same site means same host, ignoring a leading "www.". */
export function sameSite(a: string, b: string): boolean {
  try {
    const h = (u: string) => new URL(u).hostname.replace(/^www\./, "").toLowerCase()
    return h(a) === h(b)
  } catch {
    return false
  }
}

function visibleText(root: HTMLElement): { text: string; paragraphs: string[] } {
  const body = root.querySelector("body") || root
  for (const el of body.querySelectorAll("script, style, noscript, template, svg, nav, footer, header")) el.remove()
  const paragraphs = body.querySelectorAll("p, li").map((p) => squash(p.text)).filter(Boolean)
  return { text: squash(body.text), paragraphs }
}

export function extractFacts(html: string, meta: Pick<PageFacts, "url" | "finalUrl" | "status" | "ms" | "bytes" | "contentType" | "redirects">): PageFacts {
  const root = parse(html, { comment: false, blockTextElements: { script: true, style: true, noscript: true, pre: true } })
  const base = meta.finalUrl
  const head = root.querySelector("head") || root
  const metaContent = (sel: string) => squash(root.querySelector(sel)?.getAttribute("content") || "")

  const og: Record<string, string> = {}
  const twitter: Record<string, string> = {}
  for (const m of root.querySelectorAll("meta")) {
    const key = (m.getAttribute("property") || m.getAttribute("name") || "").toLowerCase()
    const value = squash(m.getAttribute("content") || "")
    if (key.startsWith("og:") && value) og[key.slice(3)] = value
    if (key.startsWith("twitter:") && value) twitter[key.slice(8)] = value
  }

  const jsonLd = { valid: 0, invalid: 0, types: [] as string[] }
  for (const s of root.querySelectorAll('script[type="application/ld+json"]')) {
    try {
      const data = JSON.parse(s.textContent || s.innerHTML)
      jsonLd.valid++
      const items = Array.isArray(data) ? data : data["@graph"] ? data["@graph"] : [data]
      for (const it of items) {
        const t = it?.["@type"]
        for (const one of Array.isArray(t) ? t : [t]) if (typeof one === "string" && !jsonLd.types.includes(one)) jsonLd.types.push(one)
      }
    } catch {
      jsonLd.invalid++
    }
  }

  const headings = root
    .querySelectorAll("h1, h2, h3, h4, h5, h6")
    .map((h) => ({ level: Number(h.tagName.slice(1)), text: squash(h.text) }))

  const images = root.querySelectorAll("img").map((i) => ({
    src: resolveUrl(i.getAttribute("src") || i.getAttribute("data-src"), base) || "",
    alt: i.hasAttribute("alt") ? (i.getAttribute("alt") ?? "") : null,
  }))

  const internalLinks = new Set<string>()
  const externalLinks = new Set<string>()
  for (const a of root.querySelectorAll("a[href]")) {
    const rel = (a.getAttribute("rel") || "").toLowerCase()
    const url = resolveUrl(a.getAttribute("href"), base)
    if (!url) continue
    if (sameSite(url, base)) {
      if (!rel.includes("nofollow")) internalLinks.add(url)
    } else externalLinks.add(url)
  }

  const mixedContent: string[] = []
  if (base.startsWith("https:")) {
    for (const el of root.querySelectorAll("img[src], script[src], link[href][rel~=stylesheet], iframe[src], source[src], video[src], audio[src]")) {
      const v = el.getAttribute("src") || el.getAttribute("href") || ""
      if (/^http:\/\//i.test(v)) mixedContent.push(v)
    }
  }

  const hreflang = root
    .querySelectorAll('link[rel="alternate"][hreflang]')
    .map((l) => l.getAttribute("hreflang") || "")
    .filter(Boolean)

  const { text, paragraphs } = visibleText(root)
  const words = text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w))
  const sentences = text.split(/[.!?。！？]+\s/).filter((s) => s.trim().split(/\s+/).length > 2)

  return {
    ...meta,
    title: squash(head.querySelector("title")?.text || root.querySelector("title")?.text || ""),
    description: metaContent('meta[name="description"]'),
    canonical: resolveUrl(root.querySelector('link[rel="canonical"]')?.getAttribute("href"), base),
    robotsMeta: metaContent('meta[name="robots"]').toLowerCase(),
    lang: root.querySelector("html")?.getAttribute("lang") || null,
    h1: headings.filter((h) => h.level === 1).map((h) => h.text),
    headings,
    wordCount: words.length,
    avgSentenceWords: sentences.length ? Math.round((words.length / sentences.length) * 10) / 10 : 0,
    longParagraphs: paragraphs.filter((p) => p.split(/\s+/).length > LIMITS.longParagraphWords).length,
    hasLists: root.querySelector("ul li, ol li") !== null,
    images,
    internalLinks: [...internalLinks],
    externalLinks: [...externalLinks],
    og,
    twitter,
    jsonLd,
    hasViewport: root.querySelector('meta[name="viewport"]') !== null,
    mixedContent,
    hreflang,
  }
}

/** Score one page. Each category starts at 100 and loses points per finding. */
export function scorePage(f: PageFacts): PageResult {
  const issues: Issue[] = []
  const s: Record<ScoreKey, number> = { technical: 100, title: 100, meta: 100, content: 100, readability: 100, images: 100, social: 100 }
  const add = (code: string, severity: Issue["severity"], category: Issue["category"], message: string, key: ScoreKey | null, cost: number) => {
    issues.push({ code, severity, category, message })
    if (key) s[key] -= cost
  }

  // Technical
  if (f.status >= 400) {
    // A broken page scores zero everywhere and reports only the status: nothing else about it matters until it loads.
    issues.push({ code: "http.error", severity: "error", category: "technical", message: `The page answers HTTP ${f.status}.` })
    const zero = { technical: 0, title: 0, meta: 0, content: 0, readability: 0, images: 0, social: 0 }
    return { facts: f, scores: { ...zero, overall: 0 }, issues }
  }
  if (f.redirects.length > 1) add("http.redirect_chain", "warning", "technical", `Reached through ${f.redirects.length} redirects. Link to the final URL directly.`, "technical", 10)
  if (f.ms > LIMITS.slowMs) add("perf.slow", "warning", "technical", `Server took ${f.ms} ms to respond. Aim for under ${LIMITS.slowMs} ms.`, "technical", 15)
  if (f.bytes > LIMITS.heavyBytes) add("perf.heavy", "warning", "technical", `HTML is ${(f.bytes / 1_000_000).toFixed(1)} MB. Keep pages lean.`, "technical", 10)
  if (f.finalUrl.startsWith("http:")) add("tech.no_https", "error", "technical", "Served over plain HTTP. Use HTTPS everywhere.", "technical", 30)
  if (f.mixedContent.length) add("tech.mixed_content", "error", "technical", `${f.mixedContent.length} resource(s) load over http:// on an https page.`, "technical", 20)
  if (!f.hasViewport) add("tech.no_viewport", "warning", "technical", "No viewport meta tag: the page will not render well on phones.", "technical", 15)
  if (!f.lang) add("tech.no_lang", "info", "technical", "The <html> element has no lang attribute.", "technical", 5)
  if (/noindex/.test(f.robotsMeta)) add("index.noindex", "warning", "technical", "This page tells search engines not to index it (robots noindex).", "technical", 10)
  if (!f.canonical) add("index.no_canonical", "info", "technical", "No canonical URL. Add <link rel=\"canonical\"> to avoid duplicate-content splits.", "technical", 5)
  else if (f.canonical.replace(/\/$/, "") !== f.finalUrl.replace(/\/$/, "")) {
    add("index.canonical_other", "info", "technical", `Canonical points elsewhere (${f.canonical}). Fine for duplicates, a mistake otherwise.`, null, 0)
  }
  if (f.jsonLd.invalid) add("schema.invalid", "error", "technical", `${f.jsonLd.invalid} JSON-LD block(s) are not valid JSON.`, "technical", 10)

  // Title
  if (!f.title) add("title.missing", "error", "title", "Missing <title>.", "title", 100)
  else if (f.title.length < LIMITS.titleMin) add("title.short", "warning", "title", `Title is ${f.title.length} characters. Aim for ${LIMITS.titleMin}-${LIMITS.titleMax}.`, "title", 30)
  else if (f.title.length > LIMITS.titleMax) add("title.long", "warning", "title", `Title is ${f.title.length} characters and may be cut off. Keep it under ${LIMITS.titleMax}.`, "title", 20)

  // Meta description
  if (!f.description) add("meta.missing", "error", "meta", "Missing meta description.", "meta", 100)
  else if (f.description.length < LIMITS.descMin) add("meta.short", "warning", "meta", `Meta description is ${f.description.length} characters. Aim for ${LIMITS.descMin}-${LIMITS.descMax}.`, "meta", 30)
  else if (f.description.length > LIMITS.descMax) add("meta.long", "warning", "meta", `Meta description is ${f.description.length} characters and may be cut off.`, "meta", 15)

  // Content and structure
  if (f.h1.length === 0) add("content.no_h1", "error", "content", "No <h1> heading.", "content", 25)
  else if (f.h1.length > 1) add("content.multiple_h1", "warning", "content", `${f.h1.length} <h1> headings. Use one per page.`, "content", 10)
  if (f.title && f.h1[0] && f.title.toLowerCase() === f.h1[0].toLowerCase()) {
    add("content.h1_equals_title", "info", "content", "The H1 repeats the title word for word. A variation can target more phrases.", null, 0)
  }
  const levels = f.headings.map((h) => h.level)
  if (levels.some((l, i) => i > 0 && l - levels[i - 1] > 1)) add("content.heading_skip", "info", "content", "Heading levels skip (for example H2 to H4).", "content", 5)
  if (f.wordCount < LIMITS.thinWords) add("content.thin", "warning", "content", `Thin content: ${f.wordCount} words. Pages that rank usually say more.`, "content", 40)
  else if (f.wordCount < LIMITS.shortWords) add("content.short", "info", "content", `${f.wordCount} words. Consider expanding to ${LIMITS.shortWords}+ where it helps the reader.`, "content", 10)
  if (f.wordCount > LIMITS.shortWords && !f.headings.some((h) => h.level === 2)) add("content.no_h2", "warning", "content", "Long page without H2 subheadings.", "content", 15)

  // Readability
  if (f.avgSentenceWords > LIMITS.longSentence) add("read.long_sentences", "warning", "readability", `Sentences average ${f.avgSentenceWords} words. Aim for under 20.`, "readability", 25)
  else if (f.avgSentenceWords > 20) add("read.longish_sentences", "info", "readability", `Sentences average ${f.avgSentenceWords} words.`, "readability", 10)
  if (f.longParagraphs) add("read.long_paragraphs", "warning", "readability", `${f.longParagraphs} paragraph(s) over ${LIMITS.longParagraphWords} words.`, "readability", 15)
  if (f.wordCount > LIMITS.shortWords && !f.hasLists) add("read.no_lists", "info", "readability", "No bullet or numbered lists on a long page.", "readability", 10)

  // Images
  const noAlt = f.images.filter((i) => i.alt === null).length
  if (noAlt) add("img.no_alt", "warning", "images", `${noAlt} of ${f.images.length} image(s) have no alt attribute.`, "images", Math.min(60, noAlt * 15))
  if (f.images.length === 0 && f.wordCount > LIMITS.shortWords) add("img.none", "info", "images", "No images on a long page.", "images", 15)

  // Links
  if (f.internalLinks.length === 0) add("links.no_internal", "warning", "links", "No internal links: this page is a dead end for visitors and crawlers.", "content", 10)
  if (f.internalLinks.length + f.externalLinks.length > LIMITS.maxLinks) add("links.too_many", "info", "links", `${f.internalLinks.length + f.externalLinks.length} links on one page.`, "content", 5)

  // Social
  if (!f.og.title) add("social.no_og_title", "warning", "social", "No og:title: shared links will guess a title.", "social", 25)
  if (!f.og.image) add("social.no_og_image", "warning", "social", "No og:image: shared links will have no picture.", "social", 35)
  if (!f.og.description) add("social.no_og_description", "info", "social", "No og:description.", "social", 15)
  if (!f.twitter.card) add("social.no_twitter_card", "info", "social", "No twitter:card meta tag.", "social", 10)

  const scores = Object.fromEntries((Object.keys(s) as ScoreKey[]).map((k) => [k, clamp(s[k])])) as Record<ScoreKey, number>
  const overall = clamp((Object.keys(WEIGHTS) as ScoreKey[]).reduce((sum, k) => sum + scores[k] * WEIGHTS[k], 0))
  return { facts: f, scores: { ...scores, overall }, issues }
}

export function analyzeHtml(html: string, meta: Parameters<typeof extractFacts>[1]): PageResult {
  return scorePage(extractFacts(html, meta))
}
