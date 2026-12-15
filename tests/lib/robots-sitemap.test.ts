import { describe, expect, it } from "vitest"
import { isAllowed, parseRobots } from "@/lib/audit/robots"
import { parseSitemap } from "@/lib/audit/sitemap"

describe("robots.txt", () => {
  const txt = `
# comment
User-agent: Googlebot
Disallow: /

User-agent: *
Disallow: /private/
Allow: /private/public-page
Disallow: /*.pdf$
Crawl-delay: 2
Sitemap: https://example.com/sitemap.xml
`
  const r = parseRobots(txt)

  it("uses the * group when there is no group for our agent", () => {
    expect(isAllowed(r, "/")).toBe(true)
    expect(isAllowed(r, "/private/x")).toBe(false)
  })
  it("lets the longest matching rule win", () => {
    expect(isAllowed(r, "/private/public-page")).toBe(true)
  })
  it("supports * and $ wildcards", () => {
    expect(isAllowed(r, "/files/report.pdf")).toBe(false)
    expect(isAllowed(r, "/files/report.pdf?x=1")).toBe(true)
  })
  it("collects sitemaps and the crawl delay", () => {
    expect(r.sitemaps).toEqual(["https://example.com/sitemap.xml"])
    expect(r.crawlDelay).toBe(2)
  })
  it("prefers a group that names our agent", () => {
    const own = parseRobots("User-agent: *\nDisallow: /\n\nUser-agent: CrawlwiseBot\nDisallow: /nope\n")
    expect(isAllowed(own, "/page")).toBe(true)
    expect(isAllowed(own, "/nope")).toBe(false)
  })
  it("allows everything with no robots file or an empty Disallow", () => {
    expect(isAllowed(null, "/anything")).toBe(true)
    expect(isAllowed(parseRobots("User-agent: *\nDisallow:\n"), "/anything")).toBe(true)
  })
})

describe("sitemap", () => {
  it("reads page urls from a urlset", () => {
    const s = parseSitemap(`<?xml version="1.0"?><urlset><url><loc> https://example.com/a </loc></url><url><loc>https://example.com/b?x=1&amp;y=2</loc></url></urlset>`)
    expect(s.pages).toEqual(["https://example.com/a", "https://example.com/b?x=1&y=2"])
    expect(s.sitemaps).toEqual([])
  })
  it("reads child sitemaps from a sitemap index", () => {
    const s = parseSitemap(`<sitemapindex><sitemap><loc>https://example.com/s1.xml</loc></sitemap></sitemapindex>`)
    expect(s.sitemaps).toEqual(["https://example.com/s1.xml"])
    expect(s.pages).toEqual([])
  })
})
