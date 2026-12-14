// Shared by the Worker (authoritative) and the admin UI (friendly errors). Pure TypeScript, no DOM, no
// Worker APIs, no dependencies, so it compiles under both tsconfigs.

export const LINKEDIN_URL_ERROR =
  'Link must be a LinkedIn post link (linkedin.com/posts/… or linkedin.com/feed/update/…)'

export const MAX_LINKEDIN_URL_LENGTH = 500

const HOSTS = ['www.linkedin.com', 'linkedin.com']
const POSTS_PATH_RE = /^\/posts\/[A-Za-z0-9_%-]{1,300}\/?$/
// The URN colons may be raw or %3A encoded. The id is 10-25 digits.
const FEED_PATH_RE = /^\/feed\/update\/urn(?::|%3A)li(?::|%3A)(activity|share|ugcPost)(?::|%3A)(\d{10,25})\/?$/i

/**
 * Returns the normalised URL (`https://www.linkedin.com/...`, no query, no fragment, no trailing slash)
 * for a LinkedIn post link, or null for anything else. Never throws.
 *
 * Every part is checked on a parsed `URL`; nothing is matched as a substring of the raw input. The raw
 * string is also checked for things `new URL()` would silently "fix" (tabs/newlines it strips, backslashes
 * it turns into slashes, and a default port it drops).
 */
export function parseLinkedInUrl(input: unknown): string | null {
  if (typeof input !== 'string') return null
  const raw = input.trim()
  if (raw.length < 1 || raw.length > MAX_LINKEDIN_URL_LENGTH) return null
  // No whitespace, control characters or backslashes anywhere (new URL() would drop or rewrite them).
  if (/[\u0000- \u007F-\u009F\\]/.test(raw)) return null

  // Authority exactly `host` (so no userinfo and no port, even a default one that URL would hide).
  const m = /^https:\/\/([^/?#]*)/i.exec(raw)
  if (!m || !HOSTS.includes((m[1] as string).toLowerCase())) return null

  let u: URL
  try {
    u = new URL(raw)
  } catch {
    return null
  }
  if (u.protocol !== 'https:') return null
  if (u.username !== '' || u.password !== '' || u.port !== '') return null
  if (!HOSTS.includes(u.hostname)) return null

  let path: string
  if (POSTS_PATH_RE.test(u.pathname)) {
    path = u.pathname.replace(/\/$/, '')
  } else {
    const f = FEED_PATH_RE.exec(u.pathname)
    if (!f) return null
    // The regex is case-insensitive, so store the canonical casing LinkedIn uses.
    const kind = ({ activity: 'activity', share: 'share', ugcpost: 'ugcPost' } as const)[
      (f[1] as string).toLowerCase() as 'activity' | 'share' | 'ugcpost'
    ]
    path = `/feed/update/urn:li:${kind}:${f[2]}`
  }
  // Query string and fragment (utm_*, trk, ...) are dropped on purpose.
  return `https://www.linkedin.com${path}`
}
