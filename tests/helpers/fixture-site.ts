// tests/helpers/fixture-site.ts
// A small in-memory website for crawler tests: good pages, weak pages, a redirect, a 404 and robots/sitemap files.
import http from "node:http"
import type { AddressInfo } from "node:net"

const words = (n: number) => Array.from({ length: n }, (_, i) => (i % 12 === 11 ? "ends." : "word")).join(" ")

function goodPage(title: string, links: string[]) {
  return `<!doctype html><html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<meta name="description" content="${"A clear and useful description of this page that explains what visitors will find here and why it matters to them.".slice(0, 150)}">
<link rel="canonical" href="PLACEHOLDER">
<meta property="og:title" content="${title}"><meta property="og:description" content="Description"><meta property="og:image" content="/og.png">
<meta name="twitter:card" content="summary_large_image">
<script type="application/ld+json">{"@context":"https://schema.org","@type":"WebPage","name":"${title}"}</script>
</head><body><h1>${title} heading</h1>
<h2>Section one</h2><p>${words(120)}</p><ul><li>One</li><li>Two</li></ul>
<h2>Section two</h2><p>${words(120)}</p><p>${words(100)}</p><p>${words(80)}</p>
<img src="/a.png" alt="A diagram">
${links.map((l) => `<a href="${l}">${l}</a>`).join(" ")}
</body></html>`
}

export function fixtureRoutes(origin: string): Record<string, { status: number; body: string; type?: string; location?: string }> {
  const good = (t: string, links: string[], path: string) => goodPage(t, links).replace("PLACEHOLDER", origin + path)
  return {
    "/": { status: 200, body: good("Fixture home page for tests", ["/about", "/thin", "/old", "/missing", "/private/secret", "/file.pdf"], "/") },
    "/about": { status: 200, body: good("About the fixture company", ["/", "/contact"], "/about") },
    "/contact": { status: 200, body: good("Contact the fixture company", ["/"], "/contact") },
    "/thin": { status: 200, body: `<html><head><title>Thin</title></head><body><p>Short.</p><img src="/x.png"><a href="/">home</a></body></html>` },
    "/old": { status: 301, body: "", location: "/about" },
    "/missing": { status: 404, body: "<html><body>Not found</body></html>" },
    "/private/secret": { status: 200, body: good("Secret page", ["/"], "/private/secret") },
    "/orphan": { status: 200, body: good("Orphan page only in sitemap", ["/"], "/orphan") },
    "/robots.txt": { status: 200, type: "text/plain", body: `User-agent: *\nDisallow: /private/\nSitemap: ${origin}/sitemap.xml\n` },
    "/sitemap.xml": {
      status: 200,
      type: "application/xml",
      body: `<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${["/", "/about", "/orphan", "/old"]
        .map((p) => `<url><loc>${origin}${p}</loc></url>`)
        .join("")}</urlset>`,
    },
  }
}

export async function startFixtureSite(): Promise<{ origin: string; close: () => Promise<void>; hits: string[] }> {
  const hits: string[] = []
  let routes: ReturnType<typeof fixtureRoutes> = {}
  const server = http.createServer((req, res) => {
    const path = (req.url || "/").split("?")[0]
    hits.push(path)
    const r = routes[path]
    if (!r) {
      res.writeHead(404, { "content-type": "text/html" })
      return res.end("<html><body>nope</body></html>")
    }
    res.writeHead(r.status, { "content-type": r.type ?? "text/html; charset=utf-8", ...(r.location ? { location: r.location } : {}) })
    res.end(r.body)
  })
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  routes = fixtureRoutes(origin)
  return { origin, hits, close: () => new Promise((resolve) => server.close(() => resolve())) }
}
