import { describe, expect, it } from "vitest"
import { csvCell } from "@/lib/csv"
import { badgeColor, renderBadge } from "@/lib/badge"
import { pageWhere, parsePageFilters } from "@/lib/page-filters"
import { parseId } from "@/lib/route-params"
import { ADVICE } from "@/lib/audit/advice"
import { readFileSync } from "node:fs"

describe("csvCell", () => {
  it("quotes separators and neutralises formulas", () => {
    expect(csvCell('a,"b"')).toBe('"a,""b"""')
    expect(csvCell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)")
    expect(csvCell(null)).toBe("")
    expect(csvCell(42)).toBe("42")
  })
})

describe("badge", () => {
  it("colours by score and escapes the label", () => {
    expect(badgeColor(95)).toBe("#2ea44f")
    expect(badgeColor(null)).toBe("#9f9f9f")
    const svg = renderBadge('<b>"x"', 88)
    expect(svg).toContain("&lt;b&gt;&quot;x&quot;")
    expect(svg).toContain(">88<")
    expect(renderBadge("seo", null)).toContain(">n/a<")
  })
})

describe("page filters", () => {
  it("ignores unknown values and keeps every value a bind parameter", () => {
    const f = parsePageFilters(new URLSearchParams("q=50%_off&issue=title.missing&severity=bogus&status=error&sort=drop table"))
    expect(f).toEqual({ q: "50%_off", issue: "title.missing", severity: null, status: "error", sort: "score" })
    const { where, params } = pageWhere(7, f)
    expect(where).not.toContain("50%")
    expect(params).toEqual([7, "%50\\%\\_off%", JSON.stringify([{ code: "title.missing" }])])
    expect(where).toContain("status >= 400")
  })
  it("rejects issue codes with odd characters", () => {
    expect(parsePageFilters(new URLSearchParams("issue=x' OR 1=1")).issue).toBeNull()
  })
})

describe("parseId", () => {
  it("accepts positive integers only", () => {
    expect(parseId("12")).toBe(12)
    for (const bad of ["0", "-1", "1.5", "abc", "", undefined, "9999999999"]) expect(parseId(bad)).toBeNull()
  })
})

describe("advice", () => {
  it("has a fix for every issue code the analyzer and crawler can emit", () => {
    const src = ["lib/audit/analyze.ts", "lib/audit/crawler.ts", "lib/audit/fetcher.ts"].map((p) => readFileSync(p, "utf8")).join("\n")
    const emitted = new Set([...src.matchAll(/"((?:http|perf|tech|index|schema|title|meta|content|read|img|links|social|site)\.[a-z_0-9]+)"/g)].map((m) => m[1]))
    const missing = [...emitted].filter((c) => !ADVICE[c])
    expect(missing).toEqual([])
    expect(emitted.size).toBeGreaterThan(40)
  })
})
