export const CDN = 'https://cdn.attainrenewables.com'
export const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

/** Image URL for a stored `src` (`<slug>/<file>`), or '' when it doesn't look like one. */
export function imageUrl(src: string): string {
  return /^[a-z0-9]+(?:-[a-z0-9]+)*\/[A-Za-z0-9._-]+$/.test(src) && !src.includes('..')
    ? `${CDN}/blog/images/${src}`
    : ''
}
export const coverUrl = (slug: string) => (SLUG_RE.test(slug) ? `${CDN}/blog/images/${slug}` : '')

export interface PostSummary {
  slug: string
  title: string
  date: string
  excerpt: string
}
export type LoadedBlock =
  | { type: 'text'; text: string }
  | { type: 'image'; src: string; alt: string; caption?: string }
export interface LoadedPost {
  slug: string
  title: string
  date: string // DD-MM-YYYY
  excerpt: string
  version: string
  blocks?: LoadedBlock[]
  content?: string
  source?: { type: 'linkedin'; url: string }
}

export const WRITE_HEADERS = { 'X-Admin-Request': '1' }

export async function readJson(res: Response): Promise<Record<string, unknown>> {
  try {
    const data: unknown = await res.json()
    return typeof data === 'object' && data !== null ? (data as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

export function errorMessage(res: Response, data: Record<string, unknown>): string {
  if (res.status === 401) return 'Your session has expired. Reload the page to sign in again (unsaved changes will be lost).'
  return typeof data.error === 'string' ? data.error : `Something went wrong (${res.status})`
}

export type Route = { name: 'new' } | { name: 'linkedin' } | { name: 'posts' } | { name: 'edit'; slug: string }
