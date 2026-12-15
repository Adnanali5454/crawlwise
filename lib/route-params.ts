// lib/route-params.ts
/** Parse a positive integer id from a dynamic route segment. Returns null for anything else. */
export function parseId(raw: string | undefined): number | null {
  if (!raw || !/^\d{1,9}$/.test(raw)) return null
  const n = Number(raw)
  return n > 0 ? n : null
}
