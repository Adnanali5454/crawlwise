<p align="center">
  <img src="docs/assets/banner.svg" alt="Crawlwise" width="100%" />
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-6366f1?style=flat-square" alt="MIT license" /></a>
  <img src="https://img.shields.io/badge/Next.js-16-000000?style=flat-square&logo=nextdotjs&logoColor=white" alt="Next.js 16" />
  <img src="https://img.shields.io/badge/PostgreSQL-16-336791?style=flat-square&logo=postgresql&logoColor=white" alt="PostgreSQL" />
  <img src="https://img.shields.io/badge/checks-45%2B-0ea5e9?style=flat-square" alt="45+ checks" />
  <img src="https://img.shields.io/badge/CLI-CI%20ready-f59e0b?style=flat-square" alt="CLI for CI" />
  <img src="https://img.shields.io/badge/tests-47-22c55e?style=flat-square" alt="Tests" />
</p>

<h3 align="center">A self-hosted SEO auditor for any website. Crawl it, score every page, and watch the score move over time.</h3>

<p align="center">
Respects robots.txt, reads your sitemap, runs 45+ on-page and site-wide checks, explains how to fix each one,<br/>
re-audits on a schedule, emails the report and publishes a score badge. Also runs from the command line as a CI gate.
</p>

---

## See it in action

<p align="center">
  <img src="docs/assets/hero.png" alt="Crawlwise hero" width="100%">
</p>

### Demo video

<p align="center">
  <a href="docs/assets/demo.mp4"><img src="docs/assets/demo.gif" alt="Crawlwise demo: sites list, score history, and the audit report" width="88%"></a>
  <br><sub>Screen recording (25 s). Click for the full-quality MP4. Signs in, opens a site, shows the audit history and drills into the latest report.</sub>
</p>

### Animated walkthrough

<p align="center">
  <a href="docs/assets/walkthrough.mp4"><img src="docs/assets/walkthrough.gif" alt="Crawlwise animated walkthrough" width="88%"></a>
  <br><sub>Feature walkthrough. Click for the MP4.</sub>
</p>

### Screenshots

<table>
<tr><td width="50%"><a href="docs/assets/01-sites.png"><img src="docs/assets/01-sites.png" alt="Sites"></a><br><b>Sites</b><br><sub>Every site you audit, with its latest score and the change since the previous audit.</sub></td><td width="50%"><a href="docs/assets/02-site-history.png"><img src="docs/assets/02-site-history.png" alt="Score over time"></a><br><b>Score over time</b><br><sub>Audit history shows the score moving as you fix issues (56 to 69 here).</sub></td></tr>
<tr><td width="50%"><a href="docs/assets/03-report.png"><img src="docs/assets/03-report.png" alt="Audit report"></a><br><b>Audit report</b><br><sub>Score, per-category breakdown and site-wide findings.</sub></td><td width="50%"><a href="docs/assets/04-report-issues.png"><img src="docs/assets/04-report-issues.png" alt="Issues with fixes"></a><br><b>Issues with fixes</b><br><sub>Every check explains how to fix it and lists the pages affected.</sub></td></tr>
<tr><td width="50%"><a href="docs/assets/cli-01-audit.png"><img src="docs/assets/cli-01-audit.png" alt="Command line and CI"></a><br><b>Command line and CI</b><br><sub>The same crawler with no database: exits 1 when below your thresholds.</sub></td><td width="50%"><a href="docs/assets/06-badge.png"><img src="docs/assets/06-badge.png" alt="Public score badge"></a><br><b>Public score badge</b><br><sub>An SVG badge with the latest score for a README or status page.</sub></td></tr>
</table>

### How it works

Add a URL and Crawlwise reads robots.txt and the sitemap, crawls politely, runs the checks on every page and rolls the results up into a score you can track, email, badge or gate a deploy on.

```mermaid
flowchart LR
  A[Site URL] --> B[robots.txt + sitemap]
  B --> C[Polite crawler<br/>concurrency + delay]
  C --> D[45+ checks per page<br/>title, meta, content, images, social, technical]
  D --> E[Site-wide findings<br/>duplicates, orphans, sitemap gaps]
  E --> F[Score per page + site]
  F --> G[(Postgres history)]
  G --> H[Report + trend]
  G --> I[Scheduled re-audit + email]
  G --> J[Public score badge]
  C -. same engine .-> K[CLI: npm run audit<br/>exit code for CI]
```

<sub>All media above was captured from a local run against seeded dummy data (fake names, `example.com` addresses). The audited site is a small dummy bakery site served locally (with some deliberate SEO problems that were fixed between the two audits), so the scores are for that demo site only. No SMTP server is configured, so no report emails were sent.</sub>

## Table of contents

- [See it in action](#see-it-in-action)
- [Why Crawlwise](#why-crawlwise)
- [What you get](#what-you-get)
- [How it works](#how-it-works)
- [Quick start](#quick-start)
- [Configuration](#configuration)
- [Your first audit](#your-first-audit)
- [What gets checked](#what-gets-checked)
- [How scores are calculated](#how-scores-are-calculated)
- [The report](#the-report)
- [Scheduled audits and email reports](#scheduled-audits-and-email-reports)
- [Public score badge](#public-score-badge)
- [Command line and CI](#command-line-and-ci)
- [Admin API](#admin-api)
- [Being a polite crawler](#being-a-polite-crawler)
- [Data model](#data-model)
- [Security](#security)
- [Testing](#testing)
- [Deployment](#deployment)
- [Project layout](#project-layout)
- [Known limits](#known-limits)
- [Roadmap](#roadmap)
- [Contributing](#contributing)
- [License and credit](#license-and-credit)

---

## Why Crawlwise

Desktop crawlers cap free crawls and live on one laptop. Hosted SEO suites charge per project and per page and keep your history in their cloud. Crawlwise is one small Next.js app and one Postgres database: point it at a site, get a scored report with concrete fixes, and keep every audit so you can see whether last week's changes helped.

| | Hosted SEO suites | Desktop crawlers | Crawlwise |
|---|---|---|---|
| **Cost** | Monthly, per project | Licence, crawl caps on the free tier | Free software on your own server |
| **History** | Yes, in their cloud | Files on one machine | Every audit in your Postgres, with deltas |
| **Scheduling and email** | Yes | Usually not | Daily, weekly or monthly, with an HTML report email |
| **CI gate** | Rare | Rare | `npm run audit -- <url> --min-score 80` exits non-zero |
| **Readable code** | No | No | About 2,000 lines of TypeScript for the engine and API |

---

## What you get

- **A real crawler.** Breadth-first, concurrent, same-site only, seeded from the sitemap, obeying robots.txt (including `*`, `$`, longest-match and `Crawl-delay`), skipping non-HTML assets and following redirects manually so every hop is checked.
- **45+ checks per page and per site.** HTTP status, redirect chains, response time, page weight, HTTPS and mixed content, viewport, language, noindex, canonicals, JSON-LD validity, titles, meta descriptions, headings, thin content, readability, image alt text, internal links, Open Graph and Twitter cards; plus duplicate titles and descriptions, broken internal links, orphan pages, pages missing from the sitemap and bad sitemap entries.
- **A fix for every finding.** Each issue code maps to one plain-language recommendation, shown in the report, the CLI and the email.
- **Scores you can track.** Seven category scores and a weighted overall score per page, averaged per audit, with the change since the previous audit everywhere it matters.
- **A report you can work from.** Category bars, site-wide findings with the affected URLs, the most common issues (click one to filter the page list), a sortable, filterable page table, a per-page detail view and CSV export.
- **Scheduled re-audits** with an emailed HTML summary through any SMTP server.
- **A public SVG badge** with the latest score, off by default and revocable.
- **A command-line auditor** that needs no database, prints a readable report or JSON, and fails a build below your threshold.
- **Safe by default.** An SSRF guard refuses private, loopback, link-local and metadata addresses on every hop, response bodies are capped, and one audit per site runs at a time under a database lease.

---

## How it works

```mermaid
flowchart LR
  A[Admin: add site / Run audit] -->|queue| Q[(audits: queued)]
  S[Scheduler tick<br/>in-process or /api/cron/tick] -->|due sites| Q
  S -->|lease 'audits'| W[Audit runner]
  Q --> W
  W --> R[robots.txt + sitemap]
  R --> C[Crawler<br/>BFS, N workers, delay]
  C -->|each page| AN[Analyzer<br/>facts, checks, scores]
  AN -->|row per page| P[(audit_pages)]
  C --> F[Site-wide findings]
  F --> D[(audits: completed<br/>summary + site issues)]
  D --> E[Email report]
  D --> B[Badge /api/badge/:token]
  D --> UI[Report UI + CSV]
```

1. Adding a site or pressing **Run audit** queues an audit (one open audit per site).
2. The worker claims it with `FOR UPDATE SKIP LOCKED`, under a lease so two app instances never crawl at once, and sends a heartbeat after every page. An audit with no heartbeat for 15 minutes is marked failed.
3. The crawler reads robots.txt, collects sitemap URLs (following sitemap indexes), then crawls breadth-first from the start URL.
4. Each HTML page is parsed once into **facts** (title, headings, words, links, images, meta tags, JSON-LD and more), then **scored**. Pages are saved as they finish, so a long audit shows progress.
5. When the crawl ends, site-wide findings are computed across all pages, the summary is stored and the email report goes out.

---

## Quick start

New to this? Follow the [step-by-step guide](docs/STEP_BY_STEP.md). It starts from an empty computer.

**Requirements:** Node.js 22+, PostgreSQL 14+ (16 recommended), or Docker.

```bash
git clone https://github.com/Adnanali5454/crawlwise.git
cd crawlwise
cp .env.example .env          # set ADMIN_PASSWORD, SESSION_SECRET and NEXT_PUBLIC_APP_URL
docker compose up -d db       # or point DATABASE_URL at your own Postgres
npm ci
npm run dev                   # http://localhost:3000/admin
```

The schema creates itself on the first request. Sign in with `ADMIN_PASSWORD`, paste a URL and press **Add and audit**.

**Everything in Docker:**

```bash
docker compose --profile full up --build
```

**Just want a report, no server?**

```bash
npm ci
npm run audit -- https://example.com --max-pages 50
```

---

## Configuration

Every variable is documented in [`.env.example`](.env.example).

| Variable | Default | Purpose |
|---|---|---|
| `DATABASE_URL` | (required) | Postgres connection string |
| `ADMIN_PASSWORD` | (required) | Admin sign-in, 8+ characters |
| `SESSION_SECRET` | (required) | 32+ random characters; signs the admin session cookie |
| `NEXT_PUBLIC_APP_URL` | `http://localhost:3000` | Public origin for links in report emails |
| `NEXT_PUBLIC_APP_NAME` | `Crawlwise` | Name in the header and browser tab |
| `CRAWLER_USER_AGENT` | `CrawlwiseBot/1.0 (+repo url)` | Sent with every request; keep a contact URL in it |
| `MAX_PAGES_PER_AUDIT` | `500` | Ceiling on any site's page limit (max 10,000) |
| `CRAWL_CONCURRENCY` | `3` | Parallel requests per audit (max 10) |
| `CRAWL_DELAY_MS` | `250` | Pause per worker between requests; raised by robots.txt `Crawl-delay` (cap 10 s) |
| `ALLOW_PRIVATE_HOSTS` | `false` | Lets the crawler reach localhost and private networks. Never enable on a public server |
| `SCHEDULER` / `SCHEDULER_INTERVAL_SECONDS` | `on` / `60` | In-process scheduler; set `off` to drive it from cron |
| `CRON_SECRET` | | Bearer token for `GET /api/cron/tick` (16+ characters) |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` | | Any SMTP server; without `SMTP_HOST`, report emails are skipped |
| `MAIL_FROM_EMAIL`, `MAIL_FROM_NAME` | | Sender of report emails |
| `BADGE_LABEL` | `seo score` | Left half of the public badge |

---

## Your first audit

1. Open `/admin`, enter `https://your-site.com` and press **Add and audit**.
2. You land on the site page; the button shows live progress (`Auditing… 37 pages`).
3. When it finishes, open **Latest report**. Start with **Site-wide findings** (broken links and duplicates hurt every page), then the **Most common issues** table: fixing one template-level problem usually lifts dozens of pages at once.
4. In **Settings**, raise the page limit, choose a re-audit schedule and add an email address for the report.
5. Fix things, press **Run audit** again and watch the deltas.

---

## What gets checked

Each finding has a stable code (used for filters, CSV and the CLI), a severity and a fix.

**Technical and indexing**

| Code | Severity | Fires when |
|---|---|---|
| `http.error` | error | Status 400 or above (the page then scores 0 and reports nothing else) |
| `http.unreachable` | error | Timeout, DNS or connection failure |
| `http.redirect_chain` | warning | More than one redirect to reach the page |
| `perf.slow` | warning | Response took over 1,500 ms |
| `perf.heavy` | warning | HTML over 2 MB |
| `tech.no_https` | error | Served over plain HTTP |
| `tech.mixed_content` | error | `http://` resources on an HTTPS page |
| `tech.no_viewport` | warning | No viewport meta tag |
| `tech.no_lang` | info | `<html>` has no `lang` |
| `index.noindex` | warning | Robots meta says `noindex` |
| `index.no_canonical` / `index.canonical_other` | info | Missing canonical, or one pointing elsewhere |
| `schema.invalid` | error | A JSON-LD block does not parse |

**Content**

| Code | Severity | Fires when |
|---|---|---|
| `title.missing` / `title.short` / `title.long` | error / warning | No title, or outside 30-60 characters |
| `meta.missing` / `meta.short` / `meta.long` | error / warning | No description, or outside 120-160 characters |
| `content.no_h1` / `content.multiple_h1` | error / warning | No H1, or more than one |
| `content.heading_skip` | info | A heading level is skipped (H2 then H4) |
| `content.no_h2` | warning | A long page with no H2 sections |
| `content.thin` / `content.short` | warning / info | Under 300 words / under 600 words |
| `content.h1_equals_title` | info | H1 repeats the title word for word |
| `read.long_sentences` / `read.longish_sentences` | warning / info | Average sentence length too high |
| `read.long_paragraphs` | warning | Paragraphs over 120 words |
| `read.no_lists` | info | A long page without lists |
| `img.no_alt` / `img.none` | warning / info | Images without an `alt` attribute / no images at all |
| `links.no_internal` / `links.too_many` | warning / info | Dead-end page / over 300 links |
| `social.no_og_title`, `social.no_og_image` | warning | Missing Open Graph title or image |
| `social.no_og_description`, `social.no_twitter_card` | info | Missing Open Graph description or Twitter card |

**Site-wide**

| Code | Severity | Fires when |
|---|---|---|
| `site.no_robots` / `site.no_sitemap` | info / warning | No robots.txt / no sitemap found |
| `site.duplicate_title` / `site.duplicate_description` | warning | Indexable pages share a title or description |
| `site.broken_link` | error | Crawled pages link to a page that fails (with the linking pages listed) |
| `site.orphan_pages` | warning | In the sitemap but linked from no crawled page |
| `site.not_in_sitemap` | info | Indexable pages reached by links but missing from the sitemap |
| `site.sitemap_bad_entries` | warning | Sitemap URLs that redirect or fail |

An empty `alt=""` counts as intentional (decorative image); only a missing attribute is flagged. A redirect whose target is crawled anyway is not scored twice.

---

## How scores are calculated

Every page starts at 100 in seven categories and loses points per finding (for example a missing title costs the title category 100, a missing og:image costs social 35, thin content costs content 40). Scores are clamped to 0-100. The overall page score is a weighted average:

| Category | Weight |
|---|---|
| Technical | 20% |
| Content | 20% |
| Title | 15% |
| Meta description | 15% |
| Readability | 10% |
| Images | 10% |
| Social | 10% |

The audit score is the mean of page scores. A page answering 4xx or 5xx scores 0 everywhere. Weights and thresholds live in `WEIGHTS` and `LIMITS` at the top of [`lib/audit/analyze.ts`](lib/audit/analyze.ts) if you want to tune them for your own sites.

---

## The report

- **Header:** overall score ring, pages crawled, errors, warnings and notices, each with the change since the previous audit, plus robots.txt status, sitemap URL count, pages blocked by robots.txt and status-code counts.
- **Scores by category** with per-category deltas.
- **Site-wide findings**, expandable to the affected URLs.
- **Most common issues**, ranked by severity then pages affected, each with its fix. Click one to filter the page table.
- **Pages:** search by URL or title, filter by severity or status (2xx, redirected, errors), sort by lowest or highest score, slowest, largest or fewest words. Click a row for every score, every issue with its fix, and the page facts (description, canonical, H1s, language, robots meta, structured data types, Open Graph tags, redirect chain, images without alt).
- **Export CSV** honours the current filters. Cells that start with `=`, `+`, `-` or `@` are prefixed so spreadsheets never run them as formulas.

---

## Scheduled audits and email reports

Set a site's schedule to daily, weekly or monthly. Each scheduler tick queues sites whose last audit is older than the interval (and none is open), then runs queued audits one after another for up to four minutes per tick.

With `SMTP_HOST` set and an email address on the site, every completed audit sends an HTML report: the score with its change, counts, the most common issues and the lowest-scoring pages, with a button to the full report.

The scheduler runs inside the server by default. On hosts that sleep between requests, set `SCHEDULER=off` and call the tick from any cron:

```bash
curl -H "Authorization: Bearer $CRON_SECRET" https://audits.example.com/api/cron/tick
```

---

## Public score badge

Turn on **Publish the badge** on a site and paste the Markdown it gives you:

```markdown
![SEO score](https://audits.example.com/api/badge/3f9898b8c7d60ac39dd736fd)
```

The badge shows the latest completed audit score, coloured green, lime, amber or red, and is cached for an hour. The token is random; turning the badge off issues a new one, so old links stop working. Unknown or unpublished tokens get a grey `n/a` badge, so the endpoint never reveals which sites exist.

---

## Command line and CI

The CLI runs the same crawler and analyzer with no database or server:

```bash
npm run audit -- https://example.com --max-pages 100 --min-score 80 --max-errors 0
```

```
Score     86 / 100
Pages     100   errors 3   warnings 41   notices 77
robots    found   sitemap urls 212   blocked by robots 4

Categories
  technical    92
  title        81
  ...
Top issues
  [error] Missing meta description. (3 pages)
          Add a meta description of 120-160 characters that summarises the page and invites the click.
...
FAILED: 3 errors is more than 0
```

| Option | Default | Meaning |
|---|---|---|
| `--max-pages <n>` | 50 | Pages to crawl |
| `--concurrency <n>` | 3 | Parallel requests |
| `--delay <ms>` | 250 | Pause between requests per worker |
| `--no-sitemap` | | Crawl from links only |
| `--min-score <n>` | | Exit 1 if the average score is below `n` |
| `--max-errors <n>` | | Exit 1 if there are more than `n` error-level issues |
| `--json` | | Print the full result (every page, issue and score) as JSON |

Exit codes: `0` passed, `1` below your thresholds, `2` usage error or the audit could not run.

**GitHub Actions example** (audit a preview deployment):

```yaml
- run: git clone --depth 1 https://github.com/Adnanali5454/crawlwise && cd crawlwise && npm ci
- run: cd crawlwise && npm run audit -- "${{ env.PREVIEW_URL }}" --max-pages 30 --min-score 80 --max-errors 0
```

---

## Admin API

All routes need the admin session cookie (`POST /api/admin/login` with `{"password": "..."}`).

| Method and path | Purpose |
|---|---|
| `GET /api/admin/sites` | Sites with their latest audit and previous score |
| `POST /api/admin/sites` | Create: `{url, name?, max_pages?, schedule?, notify_email?, public_badge?, audit?: true}` |
| `GET /api/admin/sites/:id` | Site plus its last 50 audits |
| `PATCH /api/admin/sites/:id` | Update any field above |
| `DELETE /api/admin/sites/:id` | Delete the site and all of its audits |
| `POST /api/admin/sites/:id/audits` | Run an audit now (202, or 200 with `existing: true` if one is open) |
| `GET /api/admin/audits/:id` | Audit, summary, site issues, previous audit and the ten worst pages |
| `DELETE /api/admin/audits/:id` | Delete a finished audit |
| `GET /api/admin/audits/:id/pages` | Pages: `q`, `issue`, `severity`, `status`, `sort`, `page`, `limit`; or `url` for one page in full |
| `GET /api/admin/audits/:id/export` | CSV with the same filters |
| `GET /api/badge/:token` | Public SVG badge |
| `GET /api/cron/tick` | Scheduler tick (Bearer `CRON_SECRET`) |

---

## Being a polite crawler

- Identifies itself with `CRAWLER_USER_AGENT`, which should carry a URL where site owners can learn who you are.
- Obeys robots.txt groups for `crawlwisebot` or `*`, and `Crawl-delay`.
- Defaults to 3 workers with a 250 ms pause, and caps pages per audit.
- Reads at most 5 MB per response, follows at most 5 redirects, and times out after 15 seconds.
- Only audits sites you have the right to audit. Crawling someone else's site heavily can break their terms or their server.

---

## Data model

```
sites        id, name, url, max_pages, schedule, notify_email, public_badge, badge_token
audits       id, site_id, status (queued|running|completed|failed), trigger, pages_crawled,
             avg_score, errors, warnings, notices, summary jsonb, site_issues jsonb,
             error, created_at, started_at, heartbeat_at, completed_at
audit_pages  id, audit_id, url, final_url, status, ms, bytes, title, description, word_count,
             overall, scores jsonb, issues jsonb, facts jsonb      UNIQUE (audit_id, url)
job_leases   name, holder, expires_at
```

Page facts are stored compactly (link and image counts, up to 50 images without alt), so a 500-page audit stays small. Deleting a site cascades to its audits and pages.

---

## Security

- **SSRF guard.** Before every request and every redirect hop, the host is resolved and refused if any address is private, loopback, link-local (including cloud metadata at 169.254.169.254), carrier-grade NAT, multicast or IPv4-mapped IPv6 in either notation. `localhost`, `*.localhost`, `*.internal`, non-HTTP schemes and URLs with credentials are refused. The same check runs when a site is saved.
- **Bounded work.** Body size, redirect count, timeouts, page caps and concurrency caps all have hard limits.
- **Admin auth.** A single owner password, compared in constant time, with an HMAC-signed, HttpOnly, SameSite cookie and a rate-limited login.
- **SQL.** Every value is a bind parameter. The page filters build their `WHERE` clause from fixed fragments only, and issue codes are validated against a strict pattern.
- **Output.** The badge escapes its label; CSV cells are formula-safe; email HTML is escaped.
- **Errors** returned by the API are scrubbed of connection strings and keys.

---

## Testing

```bash
npm run typecheck
npm test                                                           # unit tests
TEST_DATABASE_URL=postgres://app:app@localhost:5432/crawlwise_test npm test   # plus integration tests
```

47 tests. Unit: URL resolution and same-site rules, fact extraction (headings, links, images, JSON-LD, mixed content, script text excluded from word counts), every scoring band, error pages, score clamping, robots.txt groups, wildcards and longest-match, sitemaps and sitemap indexes, the SSRF guard (private ranges, IPv6 and mapped forms, metadata hosts, schemes, credentials), URL normalisation, CSV safety, the badge, filter parsing, and a check that every issue code the engine can emit has a fix. Crawler tests run against a local fixture website with robots.txt, a sitemap, a redirect, a 404, an orphan and a thin page. Integration tests, on a real Postgres with mail captured: a queued audit end to end, report emails with deltas, unreachable sites, stale-heartbeat recovery, schedule intervals, the lease that stops two workers crawling at once, and the badge's visibility rules. CI runs typecheck, both suites against a Postgres service, and a production build.

---

## Deployment

Crawlwise is a standard Next.js server (`output: "standalone"`).

- **Docker:** `docker build -t crawlwise .` then run with your `.env`; the image serves on port 3000.
- **Any Node host:** `npm ci && npm run build && node .next/standalone/server.js`.
- **Serverless hosts:** audits are long-running work, so prefer a long-lived server. If you must, set `SCHEDULER=off`, call `/api/cron/tick` every minute and keep `MAX_PAGES_PER_AUDIT` low enough to finish within your function time limit.

Put it behind HTTPS and set `NEXT_PUBLIC_APP_URL` to that origin.

---

## Project layout

```
app/
  admin/                    sites list, site page, audit report, login
  api/admin/                sites, audits, pages, export, login
  api/badge/[token]/        public SVG badge
  api/cron/tick/            external scheduler entry point
lib/audit/
  analyze.ts                facts extraction, checks, scoring (WEIGHTS, LIMITS)
  crawler.ts                robots + sitemap + BFS crawl, site-wide findings
  fetcher.ts                fetch with SSRF guard, redirect re-checks, size cap
  robots.ts, sitemap.ts     parsers
  advice.ts                 one fix per issue code
  summarize.ts              category averages and top issues
lib/sites.ts                validation, queueing, the audit runner
lib/jobs.ts                 lease-protected scheduler tick
lib/report.ts               HTML report email
scripts/audit.ts            command-line auditor
tests/                      unit, crawler (fixture site) and integration suites
```

---

## Known limits

- Pages are analysed as served HTML. Content rendered only by client-side JavaScript is not seen; there is no headless browser.
- Response time is server time to first full HTML, not Core Web Vitals. Use Lighthouse or field data for those.
- External links are counted but not checked.
- The SSRF check resolves the host before the request; a DNS server that changes its answer between the check and the connection (DNS rebinding) is not fully prevented. Keep `ALLOW_PRIVATE_HOSTS=false` and run the app where it cannot reach sensitive internal services if strangers can add sites.
- One admin account; one audit runs at a time per app instance.

---

## Roadmap

- [ ] Optional headless rendering for JavaScript-heavy sites
- [ ] External link checking
- [ ] Per-site check overrides (silence an issue code for one site)
- [ ] Audit-to-audit diff view: new, fixed and unchanged issues per page
- [ ] Slack and webhook notifications
- [ ] Multiple users with roles

---

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Keep `npm run typecheck` and `npm test` green, add a test beside any new check (and an entry in `lib/audit/advice.ts`, which a test enforces), and never point tests at sites you do not own: use the fixture site in `tests/helpers`.

---

## License and credit

Released under the [MIT License](LICENSE). Copyright © 2026 **Syed Ali Adnan**.

You are free to use, modify and distribute this software, including commercially. If you use Crawlwise or build on it, please credit **Syed Ali Adnan** with a link to [github.com/Adnanali5454](https://github.com/Adnanali5454) and keep the copyright notice in copies of the code.
