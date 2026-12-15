// lib/audit/types.ts
export type Severity = "error" | "warning" | "info"

export type Category = "technical" | "title" | "meta" | "content" | "readability" | "images" | "links" | "social"

export interface Issue {
  /** Stable machine id, e.g. "title.missing". Used for grouping and filters. */
  code: string
  severity: Severity
  category: Category
  message: string
}

export interface PageFacts {
  url: string
  finalUrl: string
  status: number
  ms: number
  bytes: number
  contentType: string
  redirects: string[]
  title: string
  description: string
  canonical: string | null
  robotsMeta: string
  lang: string | null
  h1: string[]
  headings: { level: number; text: string }[]
  wordCount: number
  avgSentenceWords: number
  longParagraphs: number
  hasLists: boolean
  images: { src: string; alt: string | null }[]
  internalLinks: string[]
  externalLinks: string[]
  og: Record<string, string>
  twitter: Record<string, string>
  jsonLd: { valid: number; invalid: number; types: string[] }
  hasViewport: boolean
  mixedContent: string[]
  hreflang: string[]
}

export type ScoreKey = "technical" | "title" | "meta" | "content" | "readability" | "images" | "social"

export interface PageResult {
  facts: PageFacts
  scores: Record<ScoreKey, number> & { overall: number }
  issues: Issue[]
}

export interface SiteIssue extends Issue {
  /** Pages affected (urls), capped for storage. */
  urls: string[]
}

export interface CrawlSummary {
  startUrl: string
  pages: PageResult[]
  siteIssues: SiteIssue[]
  robotsTxt: boolean
  sitemapUrls: number
  skippedByRobots: number
  avgScore: number
  counts: Record<Severity, number>
}
