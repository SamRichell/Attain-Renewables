export const BLOG_BASE_URL =
  (import.meta.env.VITE_BLOG_BASE_URL as string | undefined) ?? 'https://cdn.attainrenewables.com'

/** Resolve an image `src` from a post: absolute URLs and /paths are used as is, others live under blog/images/. */
export function resolveBlogImage(src: string): string {
  if (/^(https?:\/\/|\/)/.test(src)) return src
  return `${BLOG_BASE_URL}/blog/images/${src}`
}
