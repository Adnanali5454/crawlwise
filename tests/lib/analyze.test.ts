import { describe, expect, it } from "vitest"
import { analyzeHtml, extractFacts, resolveUrl, sameSite, scorePage } from "@/lib/audit/analyze"

const meta = (over: Partial<Parameters<typeof extractFacts>[1]> = {}) => ({
  url: "https://example.com/page", finalUrl: "https://example.com/page", status: 200, ms: 120, bytes: 20_000, contentType: "text/html", redirects: [], ...over,
})
const words = (n: number) => Array.from({ length: n }, (_, i) => (i % 12 === 11 ? "ends." : "word")).join(" ")
const codes = (html: string, m = meta()) => analyzeHtml(html, m).issues.map((i) => i.code)

const GOOD = `<!doctype html><html lang="en"><head>
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>A well written page title for search results</title>
<meta name="description" content="${"x".repeat(140)}">
<link rel="canonical" href="https://example.com/page">
<meta property="og:title" content="t"><meta property="og:description" content="d"><meta property="og:image" content="/i.png">
<meta name="twitter:card" content="summary">
<script type="application/ld+json">{"@type":"Article"}</script>
</head><body><h1>Main heading of the page</h1><h2>One</h2>${"<p>" + words(100) + "</p>".repeat(1)}${`<p>${words(100)}</p>`.repeat(3)}<ul><li>a</li></ul><h2>Two</h2>${`<p>${words(100)}</p>`.repeat(3)}
<img src="/a.png" alt="Diagram"><a href="/other">Other</a></body></html>`

describe("url helpers", () => {
  it("resolves relative links and drops fragments and non-http schemes", () => {
    expect(resolveUrl("../b?x=1#top", "https://example.com/a/c")).toBe("https://example.com/b?x=1")
    expect(resolveUrl("mailto:a@example.com", "https://example.com/")).toBeNull()
    expect(resolveUrl("javascript:void(0)", "https://example.com/")).toBeNull()
    expect(resolveUrl("", "https://example.com/")).toBeNull()
  })
  it("treats www and the apex as the same site", () => {
    expect(sameSite("https://www.example.com/x", "https://example.com/")).toBe(true)
    expect(sameSite("https://blog.example.com/x", "https://example.com/")).toBe(false)
  })
})

describe("extractFacts", () => {
  it("reads the head, headings, links and images", () => {
    const f = extractFacts(GOOD, meta())
    expect(f.title).toBe("A well written page title for search results")
    expect(f.lang).toBe("en")
    expect(f.h1).toEqual(["Main heading of the page"])
    expect(f.headings.filter((h) => h.level === 2)).toHaveLength(2)
    expect(f.internalLinks).toEqual(["https://example.com/other"])
    expect(f.images).toEqual([{ src: "https://example.com/a.png", alt: "Diagram" }])
    expect(f.jsonLd).toEqual({ valid: 1, invalid: 0, types: ["Article"] })
    expect(f.wordCount).toBeGreaterThan(690)
    expect(f.hasViewport).toBe(true)
  })
  it("counts invalid JSON-LD and mixed content", () => {
    const f = extractFacts(`<html><head><script type="application/ld+json">{bad</script></head><body><img src="http://cdn.example.com/x.png"></body></html>`, meta())
    expect(f.jsonLd.invalid).toBe(1)
    expect(f.mixedContent).toEqual(["http://cdn.example.com/x.png"])
  })
  it("does not count script and style text as words", () => {
    const f = extractFacts(`<html><body><script>var a = "lots of words here"</script><style>p { color: red }</style><p>three real words</p></body></html>`, meta())
    expect(f.wordCount).toBe(3)
  })
})

describe("scorePage", () => {
  it("gives a complete page a high score with no errors or warnings", () => {
    const r = analyzeHtml(GOOD, meta())
    expect(r.issues.filter((i) => i.severity !== "info")).toEqual([])
    expect(r.scores.overall).toBeGreaterThanOrEqual(95)
  })
  it("flags a bare page on every category", () => {
    const c = codes(`<html><body><p>Hi</p></body></html>`, meta({ finalUrl: "http://example.com/page" }))
    for (const code of ["title.missing", "meta.missing", "content.no_h1", "content.thin", "tech.no_https", "tech.no_viewport", "tech.no_lang", "social.no_og_image", "links.no_internal", "index.no_canonical"]) {
      expect(c).toContain(code)
    }
  })
  it("checks title and description length bands", () => {
    expect(codes(`<title>Short</title>`)).toContain("title.short")
    expect(codes(`<title>${"t".repeat(80)}</title>`)).toContain("title.long")
    expect(codes(`<meta name="description" content="${"d".repeat(50)}">`)).toContain("meta.short")
    expect(codes(`<meta name="description" content="${"d".repeat(200)}">`)).toContain("meta.long")
  })
  it("reports multiple H1s and skipped heading levels", () => {
    const c = codes(`<h1>a</h1><h1>b</h1><h2>c</h2><h4>d</h4>`)
    expect(c).toContain("content.multiple_h1")
    expect(c).toContain("content.heading_skip")
  })
  it("reports noindex, a foreign canonical and slow or heavy responses", () => {
    const c = codes(`<meta name="robots" content="noindex"><link rel="canonical" href="https://example.com/elsewhere">`, meta({ ms: 4000, bytes: 3_000_000 }))
    expect(c).toEqual(expect.arrayContaining(["index.noindex", "index.canonical_other", "perf.slow", "perf.heavy"]))
  })
  it("reports images without alt and redirect chains", () => {
    const c = codes(`<img src="/a.png"><img src="/b.png" alt="">`, meta({ redirects: ["https://example.com/a", "https://example.com/b"] }))
    expect(c).toContain("img.no_alt")
    expect(c).toContain("http.redirect_chain")
  })
  it("scores an error page zero and reports only the status", () => {
    const r = analyzeHtml("<html><body>gone</body></html>", meta({ status: 404 }))
    expect(r.scores.overall).toBe(0)
    expect(r.issues.map((i) => i.code)).toEqual(["http.error"])
  })
  it("keeps every score within 0-100", () => {
    const f = extractFacts("", meta({ finalUrl: "http://example.com/", ms: 99_999, bytes: 99_999_999, redirects: ["a", "b", "c"] }))
    const r = scorePage(f)
    for (const v of Object.values(r.scores)) {
      expect(v).toBeGreaterThanOrEqual(0)
      expect(v).toBeLessThanOrEqual(100)
    }
  })
})
