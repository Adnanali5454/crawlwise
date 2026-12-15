import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { crawlSite, normalizeUrl, siteFindings } from "@/lib/audit/crawler"
import { startFixtureSite } from "../helpers/fixture-site"

describe("normalizeUrl", () => {
  it("drops fragments, default ports and tracking parameters, and lower-cases the host", () => {
    expect(normalizeUrl("HTTPS://Example.com:443/a?utm_source=x&b=2#top")).toBe("https://example.com/a?b=2")
  })
})

describe("crawlSite against a fixture website", () => {
  let site: Awaited<ReturnType<typeof startFixtureSite>>
  let result: Awaited<ReturnType<typeof crawlSite>>

  beforeAll(async () => {
    process.env.ALLOW_PRIVATE_HOSTS = "true"
    site = await startFixtureSite()
    result = await crawlSite(site.origin, { maxPages: 50, concurrency: 2, delayMs: 0 })
  })
  afterAll(async () => {
    delete process.env.ALLOW_PRIVATE_HOSTS
    await site.close()
  })

  const urls = () => result.pages.map((p) => new URL(p.facts.url).pathname).sort()

  it("follows links and the sitemap, and skips assets", () => {
    expect(urls()).toEqual(["/", "/about", "/contact", "/missing", "/orphan", "/thin"])
    expect(site.hits).not.toContain("/file.pdf")
  })
  it("respects robots.txt", () => {
    expect(site.hits).not.toContain("/private/secret")
    expect(result.skippedByRobots).toBe(1)
    expect(result.robotsTxt).toBe(true)
  })
  it("does not score a redirect target twice", () => {
    expect(result.pages.filter((p) => p.facts.finalUrl.endsWith("/about"))).toHaveLength(1)
  })
  it("finds broken links, orphans and bad sitemap entries", () => {
    const codes = result.siteIssues.map((i) => i.code)
    expect(codes).toEqual(expect.arrayContaining(["site.broken_link", "site.orphan_pages", "site.sitemap_bad_entries"]))
    expect(result.siteIssues.find((i) => i.code === "site.orphan_pages")!.urls).toEqual([`${site.origin}/orphan`])
    expect(result.siteIssues.find((i) => i.code === "site.sitemap_bad_entries")!.urls).toEqual([`${site.origin}/old`])
    expect(result.siteIssues.find((i) => i.code === "site.broken_link")!.urls).toEqual([`${site.origin}/`])
  })
  it("averages page scores and counts issues by severity", () => {
    const avg = Math.round(result.pages.reduce((s, p) => s + p.scores.overall, 0) / result.pages.length)
    expect(result.avgScore).toBe(avg)
    expect(result.counts.error).toBeGreaterThan(0)
  })
  it("stops at maxPages", async () => {
    const small = await crawlSite(site.origin, { maxPages: 2, concurrency: 3, delayMs: 0 })
    expect(small.pages).toHaveLength(2)
  })
  it("refuses a private start URL when the guard is on", async () => {
    delete process.env.ALLOW_PRIVATE_HOSTS
    await expect(crawlSite(site.origin, { maxPages: 1 })).rejects.toThrow(/private/i)
    process.env.ALLOW_PRIVATE_HOSTS = "true"
  })
})

describe("siteFindings", () => {
  it("reports missing robots.txt and sitemap", () => {
    const codes = siteFindings([], { robotsTxt: false, sitemapCount: 0, inSitemap: new Set(), linkedFrom: new Map(), start: "https://example.com/" }).map((i) => i.code)
    expect(codes).toEqual(["site.no_robots", "site.no_sitemap"])
  })
})
