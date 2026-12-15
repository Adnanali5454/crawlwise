// lib/badge.ts
// Shields-style SVG badge: "seo score | 87".

export function badgeColor(score: number | null): string {
  if (score === null) return "#9f9f9f"
  if (score >= 90) return "#2ea44f"
  if (score >= 75) return "#7cb342"
  if (score >= 50) return "#f0ad4e"
  return "#e05d44"
}

// Rough per-character width of 11px Verdana, enough to size the two halves.
const width = (s: string) => Math.round(s.length * 6.6 + 12)

export function renderBadge(label: string, score: number | null): string {
  const value = score === null ? "n/a" : String(score)
  const lw = width(label)
  const vw = width(value)
  const total = lw + vw
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!)
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${total}" height="20" role="img" aria-label="${esc(label)}: ${value}">
<linearGradient id="s" x2="0" y2="100%"><stop offset="0" stop-color="#bbb" stop-opacity=".1"/><stop offset="1" stop-opacity=".1"/></linearGradient>
<clipPath id="r"><rect width="${total}" height="20" rx="3" fill="#fff"/></clipPath>
<g clip-path="url(#r)"><rect width="${lw}" height="20" fill="#555"/><rect x="${lw}" width="${vw}" height="20" fill="${badgeColor(score)}"/><rect width="${total}" height="20" fill="url(#s)"/></g>
<g fill="#fff" text-anchor="middle" font-family="Verdana,Geneva,DejaVu Sans,sans-serif" font-size="11">
<text x="${lw / 2}" y="14">${esc(label)}</text><text x="${lw + vw / 2}" y="14">${value}</text></g></svg>`
}
