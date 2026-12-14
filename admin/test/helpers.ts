import { env as workerEnv } from 'cloudflare:workers'
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, type JWK, type JWTVerifyGetKey } from 'jose'
import { handleRequest } from '../worker/index'
import type { Env } from '../worker/env'

export const ORIGIN = 'https://admin.example.test'
export const ISSUER = 'https://team.cloudflareaccess.com'
export const AUD = 'test-aud-tag'
export const ADMIN = 'admin@example.test'

const pair = await generateKeyPair('RS256', { extractable: true })
const other = await generateKeyPair('RS256', { extractable: true })
const pubJwk: JWK = { ...(await exportJWK(pair.publicKey)), kid: 'k1', alg: 'RS256', use: 'sig' }
export const keySet: JWTVerifyGetKey = createLocalJWKSet({ keys: [pubJwk] })

export function makeEnv(overrides: Partial<Env> = {}): Env {
  return {
    BLOG_BUCKET: (workerEnv as unknown as Env).BLOG_BUCKET,
    ACCESS_TEAM_DOMAIN: 'team.cloudflareaccess.com',
    ACCESS_AUD: AUD,
    ALLOWED_EMAILS: 'Admin@Example.test, other@example.test',
    ADMIN_ORIGIN: ORIGIN,
    PUBLIC_SITE_URL: 'https://www.example.test',
    ...overrides,
  }
}

export async function signToken(
  opts: { email?: string | null; aud?: string; iss?: string; exp?: string | number; key?: CryptoKey } = {},
): Promise<string> {
  const jwt = new SignJWT(opts.email === null ? {} : { email: opts.email ?? ADMIN })
    .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
    .setIssuer(opts.iss ?? ISSUER)
    .setAudience(opts.aud ?? AUD)
    .setIssuedAt()
    .setExpirationTime(opts.exp ?? '1h')
  return jwt.sign(opts.key ?? pair.privateKey)
}
export const signWithWrongKey = (email = ADMIN) => signToken({ email, key: other.privateKey })

export function b64url(s: string): string {
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export async function call(request: Request, e: Env = makeEnv()): Promise<Response> {
  return handleRequest(request, e, () => keySet)
}

export async function get(path: string, token?: string, e?: Env): Promise<Response> {
  const headers: Record<string, string> = {}
  if (token) headers['Cf-Access-Jwt-Assertion'] = token
  return call(new Request(`${ORIGIN}${path}`, { headers }), e)
}

// ---- image fixtures ----
export const PNG = (extra = 16) => new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...new Array(extra).fill(1)])
export const JPG = () => new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4])
export const WEBP = () => new Uint8Array([0x52, 0x49, 0x46, 0x46, 4, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 1, 2])
export const GIF = () => new TextEncoder().encode('GIF89a\x01\x00\x01\x00')
export const SVG = () => new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')

export interface UploadOptions {
  meta?: unknown
  rawMeta?: string
  files?: Record<string, { bytes: Uint8Array; type?: string; name?: string }>
  extraFields?: Record<string, string>
  token?: string | null
  origin?: string | null
  adminHeader?: string | null
  contentLength?: 'auto' | 'none' | number
}

export const goodMeta = () => ({
  title: 'Solar Panels Explained',
  date: '04-05-2026',
  excerpt: 'How solar panels work.',
  blocks: [
    { type: 'text', text: 'First paragraph.' },
    { type: 'image', file: 'img0', alt: 'A panel', caption: 'Roof' },
    { type: 'text', text: 'Second paragraph.' },
  ],
})
export const goodFiles = () => ({
  cover: { bytes: JPG(), type: 'image/jpeg', name: 'cover.jpg' },
  img0: { bytes: PNG(), type: 'image/png', name: 'a.png' },
})

export async function uploadRequest(o: UploadOptions = {}): Promise<Request> {
  const fd = new FormData()
  fd.append('meta', o.rawMeta ?? JSON.stringify(o.meta ?? goodMeta()))
  for (const [name, f] of Object.entries(o.files ?? goodFiles())) {
    fd.append(name, new File([f.bytes], f.name ?? 'x.bin', { type: f.type ?? 'application/octet-stream' }))
  }
  for (const [k, v] of Object.entries(o.extraFields ?? {})) fd.append(k, v)
  const res = new Response(fd)
  const body = await res.arrayBuffer()
  const headers: Record<string, string> = { 'Content-Type': res.headers.get('content-type')! }
  const token = o.token === undefined ? await signToken() : o.token
  if (token) headers['Cf-Access-Jwt-Assertion'] = token
  if (o.origin !== null) headers['Origin'] = o.origin ?? ORIGIN
  if (o.adminHeader !== null) headers['X-Admin-Request'] = o.adminHeader ?? '1'
  const cl = o.contentLength ?? 'auto'
  if (cl === 'auto') headers['Content-Length'] = String(body.byteLength)
  else if (cl !== 'none') headers['Content-Length'] = String(cl)
  return new Request(`${ORIGIN}/api/posts`, { method: 'POST', headers, body })
}

export async function seedBucket(index: unknown = [{ id: 7, title: 'Old', slug: 'old', date: '01-01-2026', excerpt: 'x', image: 'old' }]) {
  const bucket = (workerEnv as unknown as Env).BLOG_BUCKET
  let cursor: string | undefined
  do {
    const list = await bucket.list({ cursor })
    await Promise.all(list.objects.map((o) => bucket.delete(o.key)))
    cursor = list.truncated ? list.cursor : undefined
  } while (cursor)
  await bucket.put('blog/index.json', JSON.stringify(index))
  return bucket
}

// ---- edit / delete helpers ----
export interface ApiOptions {
  token?: string | null
  origin?: string | null
  adminHeader?: string | null
  body?: BodyInit | null
  contentType?: string | null
  contentLength?: 'auto' | 'none' | number
}

/** A request to any /api path with the usual auth + CSRF headers (each can be overridden or removed). */
export async function api(method: string, path: string, o: ApiOptions = {}): Promise<Request> {
  const headers: Record<string, string> = {}
  const token = o.token === undefined ? await signToken() : o.token
  if (token) headers['Cf-Access-Jwt-Assertion'] = token
  if (o.origin !== null) headers['Origin'] = o.origin ?? ORIGIN
  if (o.adminHeader !== null) headers['X-Admin-Request'] = o.adminHeader ?? '1'
  if (o.contentType) headers['Content-Type'] = o.contentType
  let body: ArrayBuffer | undefined
  if (o.body !== undefined && o.body !== null) {
    body = await new Response(o.body).arrayBuffer()
    const cl = o.contentLength ?? 'auto'
    if (cl === 'auto') headers['Content-Length'] = String(body.byteLength)
    else if (cl !== 'none') headers['Content-Length'] = String(cl)
  }
  return new Request(`${ORIGIN}${path}`, { method, headers, body })
}

export const deleteRequest = (slug: string, confirm: unknown = slug, o: ApiOptions = {}) =>
  api('DELETE', `/api/posts/${slug}`, {
    body: JSON.stringify({ confirm }),
    contentType: 'application/json',
    ...o,
  })

export interface EditOptions extends ApiOptions {
  meta?: unknown
  rawMeta?: string
  files?: Record<string, { bytes: Uint8Array; type?: string }>
  extraFields?: Record<string, string>
}

export async function editRequest(slug: string, o: EditOptions = {}): Promise<Request> {
  const fd = new FormData()
  fd.append('meta', o.rawMeta ?? JSON.stringify(o.meta))
  for (const [name, f] of Object.entries(o.files ?? {})) {
    fd.append(name, new File([f.bytes], 'x.bin', { type: f.type ?? 'application/octet-stream' }))
  }
  for (const [k, v] of Object.entries(o.extraFields ?? {})) fd.append(k, v)
  const res = new Response(fd)
  return api('PUT', `/api/posts/${slug}`, {
    ...o,
    body: await res.arrayBuffer(),
    contentType: res.headers.get('content-type')!,
  })
}

export interface SeedPostOptions {
  slug?: string
  legacy?: boolean
  images?: string[]
  extraImages?: number
}

/**
 * Seeds a post the way the Worker would have written it (or a legacy one with only `content`),
 * its cover, its images and its index entry. Returns the keys and the post's etag.
 */
export async function seedPost(bucket: R2Bucket, o: SeedPostOptions = {}) {
  const slug = o.slug ?? 'solar'
  const imgs = o.images ?? (o.legacy ? [] : [`${slug}/0-aaaaaaaa.png`, `${slug}/1-bbbbbbbb.jpg`])
  const blocks: unknown[] = [{ type: 'text', text: 'Intro.' }]
  imgs.forEach((src, i) => {
    blocks.push({ type: 'image', src, alt: `alt ${i}`, caption: `cap ${i}` }, { type: 'text', text: `After ${i}.` })
  })
  for (const src of imgs) {
    await bucket.put(`blog/images/${src}`, src.endsWith('.png') ? PNG() : JPG(), {
      httpMetadata: { contentType: src.endsWith('.png') ? 'image/png' : 'image/jpeg' },
    })
  }
  const body = o.legacy
    ? { title: `Post ${slug}`, slug, date: '01-02-2026', content: '<p>Hello<br><br>World</p>' }
    : { title: `Post ${slug}`, slug, date: '01-02-2026', blocks }
  await bucket.put(`blog/posts/${slug}.json`, JSON.stringify(body), {
    httpMetadata: { contentType: 'application/json', cacheControl: 'public, max-age=60' },
    customMetadata: { createdBy: 'creator@example.test', createdAt: '2026-01-01T00:00:00.000Z' },
  })
  await bucket.put(`blog/images/${slug}`, JPG(), { httpMetadata: { contentType: 'image/jpeg' } })
  const idx = (await (await bucket.get('blog/index.json'))!.json()) as Record<string, unknown>[]
  idx.push({ id: 1 + Math.max(0, ...idx.map((e) => Number(e.id) || 0)), title: `Post ${slug}`, slug, date: '01-02-2026', excerpt: `Excerpt ${slug}`, image: slug })
  await bucket.put('blog/index.json', JSON.stringify(idx), { httpMetadata: { contentType: 'application/json' } })
  const etag = (await bucket.head(`blog/posts/${slug}.json`))!.etag
  return { slug, imgs, etag }
}

export async function allKeys(bucket: R2Bucket, prefix?: string): Promise<string[]> {
  const out: string[] = []
  let cursor: string | undefined
  do {
    const l = await bucket.list({ prefix, cursor })
    out.push(...l.objects.map((o) => o.key))
    cursor = l.truncated ? l.cursor : undefined
  } while (cursor)
  return out.sort()
}
