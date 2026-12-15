export const BLOG_BASE_URL =
  (import.meta.env.VITE_BLOG_BASE_URL as string | undefined) ?? 'https://cdn.attainrenewables.com'

/** Resolve an image `src` from a post: absolute URLs and /paths are used as is, others live under blog/images/. */
export function resolveBlogImage(src: string): string {
  if (/^(https?:\/\/|\/)/.test(src)) return src
  return `${BLOG_BASE_URL}/blog/images/${src}`
}

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]

/** Format a stored post date ("DD-MM-YYYY", also accepts "YYYY-MM-DD") as "4 May 2026". Unparseable values are returned as is. */
export function formatPostDate(raw: string): string {
  const m = /^(\d{1,2})-(\d{1,2})-(\d{4})$/.exec(raw) ?? null
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(raw)
  const [d, mo, y] = m ? [m[1], m[2], m[3]] : iso ? [iso[3], iso[2], iso[1]] : []
  const month = MONTHS[Number(mo) - 1]
  if (!d || !y || !month) return raw
  return `${Number(d)} ${month} ${y}`
}
