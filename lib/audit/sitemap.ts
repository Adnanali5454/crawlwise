// lib/audit/sitemap.ts
// Reads sitemap.xml files, including sitemap indexes, into a list of page URLs.
import { fetchPage } from "./fetcher"

export function parseSitemap(xml: string): { pages: string[]; sitemaps: string[] } {
  const locs = (tag: string) =>
    [...xml.matchAll(new RegExp(`<${tag}\\b[^>]*>[\\s\\S]*?<loc>\\s*([^<\\s]+)\\s*</loc>`, "gi"))].map((m) =>
      m[1].replace(/&amp;/g, "&").trim(),
    )
  return { pages: locs("url"), sitemaps: locs("sitemap") }
}

/** Follow sitemap indexes breadth-first, stopping at maxUrls pages or maxFiles files. */
export async function collectSitemapUrls(start: string[], opts: { maxUrls: number; maxFiles?: number }): Promise<string[]> {
  const queue = [...start]
  const seenFiles = new Set<string>()
  const pages = new Set<string>()
  const maxFiles = opts.maxFiles ?? 20
  while (queue.length && seenFiles.size < maxFiles && pages.size < opts.maxUrls) {
    const file = queue.shift()!
    if (seenFiles.has(file)) continue
    seenFiles.add(file)
    try {
      const res = await fetchPage(file, { accept: "application/xml,text/xml;q=0.9,*/*;q=0.5", maxBytes: 20_000_000 })
      if (res.status !== 200) continue
      const parsed = parseSitemap(res.body)
      for (const p of parsed.pages) {
        if (pages.size >= opts.maxUrls) break
        pages.add(p)
      }
      queue.push(...parsed.sitemaps)
    } catch {
      // A missing or broken sitemap is reported by the crawler as a site issue, never fatal.
    }
  }
  return [...pages]
}
