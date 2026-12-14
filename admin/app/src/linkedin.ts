// Pure helpers for the Import from LinkedIn page (no DOM, so they unit-test in plain vitest).

const ID_RE = /(?:activity|share|ugcPost)(?:-|:|%3A)(\d{19})(?!\d)/i

/** Today as YYYY-MM-DD (local time), the format of <input type="date">. */
export function todayIso(now: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`
}

/**
 * LinkedIn post ids embed their creation time: the id shifted right by 22 bits is milliseconds since 1970.
 * Returns YYYY-MM-DD for a link whose id decodes to a date between 2010 and tomorrow, otherwise today.
 * Convenience only: the server validates the date like any other.
 */
export function dateFromLinkedInUrl(url: string, now: Date = new Date()): string {
  const m = ID_RE.exec(url)
  if (!m) return todayIso(now)
  try {
    const ms = Number(BigInt(m[1] as string) >> 22n)
    const d = new Date(ms)
    const tomorrow = now.getTime() + 24 * 60 * 60 * 1000
    if (Number.isNaN(d.getTime()) || ms < Date.UTC(2010, 0, 1) || ms > tomorrow) return todayIso(now)
    return todayIso(d)
  } catch {
    return todayIso(now)
  }
}
