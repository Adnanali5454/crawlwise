// lib/audit/robots.ts
// Minimal robots.txt support: groups for our user agent or "*", Allow/Disallow with * and $,
// longest match wins (as Google documents), plus Sitemap lines.

export interface Robots {
  rules: { allow: boolean; pattern: string }[]
  sitemaps: string[]
  crawlDelay: number | null
}

export function parseRobots(text: string, agent = "crawlwisebot"): Robots {
  const groups: { agents: string[]; rules: { allow: boolean; pattern: string }[]; delay: number | null }[] = []
  const sitemaps: string[] = []
  let current: (typeof groups)[number] | null = null
  let lastWasAgent = false

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, "").trim()
    if (!line) continue
    const idx = line.indexOf(":")
    if (idx < 0) continue
    const key = line.slice(0, idx).trim().toLowerCase()
    const value = line.slice(idx + 1).trim()
    if (key === "sitemap") {
      if (value) sitemaps.push(value)
      continue
    }
    if (key === "user-agent") {
      if (!current || !lastWasAgent) {
        current = { agents: [], rules: [], delay: null }
        groups.push(current)
      }
      current.agents.push(value.toLowerCase())
      lastWasAgent = true
      continue
    }
    lastWasAgent = false
    if (!current) continue
    if (key === "allow" || key === "disallow") {
      if (key === "disallow" && value === "") continue // "Disallow:" with no path allows everything
      current.rules.push({ allow: key === "allow", pattern: value })
    } else if (key === "crawl-delay") {
      const n = Number(value)
      if (Number.isFinite(n) && n >= 0) current.delay = n
    }
  }

  const specific = groups.filter((g) => g.agents.some((a) => a !== "*" && agent.toLowerCase().includes(a)))
  const chosen = specific.length ? specific : groups.filter((g) => g.agents.includes("*"))
  return {
    rules: chosen.flatMap((g) => g.rules),
    sitemaps,
    crawlDelay: chosen.find((g) => g.delay !== null)?.delay ?? null,
  }
}

function patternToRegex(pattern: string): RegExp {
  const anchored = pattern.endsWith("$")
  const body = (anchored ? pattern.slice(0, -1) : pattern)
    .split("*")
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
    .join(".*")
  return new RegExp(`^${body}${anchored ? "$" : ""}`)
}

/** Is this path (with query) allowed? Longest matching rule wins; ties go to Allow. */
export function isAllowed(robots: Robots | null, pathWithQuery: string): boolean {
  if (!robots || robots.rules.length === 0) return true
  let best: { allow: boolean; len: number } | null = null
  for (const r of robots.rules) {
    if (!patternToRegex(r.pattern).test(pathWithQuery)) continue
    const len = r.pattern.length
    if (!best || len > best.len || (len === best.len && r.allow)) best = { allow: r.allow, len }
  }
  return best ? best.allow : true
}
