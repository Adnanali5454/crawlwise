// scripts/audit.ts
// Command-line audit: crawl a site, print a report and exit non-zero when it falls below your bar.
// No database needed. Usage: npm run audit -- https://example.com --max-pages 50 --min-score 80
import { crawlSite } from "@/lib/audit/crawler"
import { adviceFor } from "@/lib/audit/advice"
import { summarize } from "@/lib/audit/summarize"

const HELP = `Usage: npm run audit -- <url> [options]

Options:
  --max-pages <n>    Pages to crawl (default 50, max 10000)
  --concurrency <n>  Parallel requests (default 3, max 10)
  --delay <ms>       Pause between requests per worker (default 250)
  --no-sitemap       Do not seed the crawl from the sitemap
  --min-score <n>    Exit with code 1 when the average score is below n
  --max-errors <n>   Exit with code 1 when there are more than n error-level issues
  --json             Print the full result as JSON instead of the text report
  -h, --help         Show this help
`

function parseArgs(argv: string[]) {
  const out = { url: "", maxPages: 50, concurrency: 3, delay: 250, sitemap: true, minScore: null as number | null, maxErrors: null as number | null, json: false }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    const num = () => {
      const v = Number(argv[++i])
      if (!Number.isFinite(v) || v < 0) throw new Error(`${a} needs a number`)
      return v
    }
    if (a === "-h" || a === "--help") { process.stdout.write(HELP); process.exit(0) }
    else if (a === "--max-pages") out.maxPages = num()
    else if (a === "--concurrency") out.concurrency = num()
    else if (a === "--delay") out.delay = num()
    else if (a === "--no-sitemap") out.sitemap = false
    else if (a === "--min-score") out.minScore = num()
    else if (a === "--max-errors") out.maxErrors = num()
    else if (a === "--json") out.json = true
    else if (a.startsWith("-")) throw new Error(`Unknown option ${a}`)
    else out.url = a
  }
  if (!out.url) throw new Error("Give the URL to audit")
  if (!/^https?:\/\//i.test(out.url)) out.url = `https://${out.url}`
  return out
}

const color = (code: number, s: string) => (process.stdout.isTTY ? `\x1b[${code}m${s}\x1b[0m` : s)
const tone = (n: number) => color(n >= 90 ? 32 : n >= 50 ? 33 : 31, String(n))

async function main() {
  let args: ReturnType<typeof parseArgs>
  try {
    args = parseArgs(process.argv.slice(2))
  } catch (err) {
    process.stderr.write(`${(err as Error).message}\n\n${HELP}`)
    process.exit(2)
  }
  if (!args.json) process.stderr.write(`Auditing ${args.url} (up to ${args.maxPages} pages)…\n`)
  const result = await crawlSite(args.url, {
    maxPages: args.maxPages,
    concurrency: args.concurrency,
    delayMs: args.delay,
    useSitemap: args.sitemap,
    onPage: (_p, done) => { if (!args.json && process.stderr.isTTY) process.stderr.write(`\r  ${done} pages`) },
  })
  if (!args.json && process.stderr.isTTY) process.stderr.write("\n")

  const failed: string[] = []
  if (args.minScore !== null && result.avgScore < args.minScore) failed.push(`average score ${result.avgScore} is below ${args.minScore}`)
  if (args.maxErrors !== null && result.counts.error > args.maxErrors) failed.push(`${result.counts.error} errors is more than ${args.maxErrors}`)

  if (args.json) {
    process.stdout.write(JSON.stringify({ ...result, passed: failed.length === 0, failures: failed }, null, 2) + "\n")
  } else {
    const s = summarize(result)
    const lines = [
      "",
      `Score     ${tone(result.avgScore)} / 100`,
      `Pages     ${result.pages.length}   errors ${result.counts.error}   warnings ${result.counts.warning}   notices ${result.counts.info}`,
      `robots    ${result.robotsTxt ? "found" : "missing"}   sitemap urls ${result.sitemapUrls}   blocked by robots ${result.skippedByRobots}`,
      "",
      "Categories",
      ...Object.entries(s.categories).map(([k, v]) => `  ${k.padEnd(12)} ${tone(v)}`),
      "",
      "Site-wide findings",
      ...(result.siteIssues.length ? result.siteIssues.map((i) => `  [${i.severity}] ${i.message}`) : ["  none"]),
      "",
      "Top issues",
      ...s.topIssues.slice(0, 15).flatMap((i) => [`  [${i.severity}] ${i.message} (${i.pages} pages)`, ...(adviceFor(i.code) ? [`          ${color(2, adviceFor(i.code)!)}`] : [])]),
      "",
      "Lowest scoring pages",
      ...[...result.pages].sort((a, b) => a.scores.overall - b.scores.overall).slice(0, 10).map((p) => `  ${tone(p.scores.overall).padStart(3)}  ${p.facts.url}`),
      "",
    ]
    process.stdout.write(lines.join("\n") + "\n")
    if (failed.length) process.stdout.write(color(31, `FAILED: ${failed.join("; ")}`) + "\n")
  }
  process.exit(failed.length ? 1 : 0)
}

main().catch((err) => {
  process.stderr.write(`Audit failed: ${err instanceof Error ? err.message : String(err)}\n`)
  process.exit(2)
})
