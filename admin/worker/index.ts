import type { JWTVerifyGetKey } from 'jose'
import { getRemoteKeySet, verifyAccess } from './auth'
import type { Env } from './env'
import { deletePost, editPost, getPost, listPosts, PublishError, publishPost } from './publish'
import { parseEdit, parsePathSlug, parseUpload, ValidationError } from './validate'

export const MAX_BODY_BYTES = 30 * 1024 * 1024

export const CSP =
  "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' blob: data: https://cdn.attainrenewables.com; connect-src 'self'; font-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'"

function json(body: unknown, status: number, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
      'Content-Security-Policy': CSP,
      ...extra,
    },
  })
}

const err = (message: string, status: number, extra?: Record<string, string>) =>
  json({ error: message }, status, extra)

/** Caps the real number of bytes read, in case Content-Length lies. */
function limitStream(body: ReadableStream<Uint8Array>, limit: number): ReadableStream<Uint8Array> {
  let seen = 0
  return body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        seen += chunk.byteLength
        if (seen > limit) throw new PublishError(413, 'Upload is too large')
        controller.enqueue(chunk)
      },
    }),
  )
}

/** CSRF: exact Origin plus a custom header (cross-site forms can't set either). Used by every write. */
function csrfOk(request: Request, env: Env): boolean {
  return request.headers.get('Origin') === env.ADMIN_ORIGIN.trim() && request.headers.get('X-Admin-Request') === '1'
}

/** Content-Length is required and checked before the body is touched. */
function checkLength(request: Request, max: number, tooLarge: string): Response | null {
  const cl = request.headers.get('Content-Length')
  if (cl === null || !/^\d{1,15}$/.test(cl)) return err('Content-Length required', 411)
  if (Number(cl) > max) return err(tooLarge, 413)
  return null
}

/** Size check, content-type check and a capped read of a multipart upload. */
async function readUpload(request: Request): Promise<FormData | Response> {
  const tooLong = checkLength(request, MAX_BODY_BYTES, 'Upload is too large (30 MB maximum)')
  if (tooLong) return tooLong
  const contentType = request.headers.get('Content-Type') ?? ''
  if (!/^multipart\/form-data\s*;/i.test(contentType) || !request.body) {
    return err('Upload must be multipart/form-data', 400)
  }
  try {
    return await new Response(limitStream(request.body, MAX_BODY_BYTES), {
      headers: { 'Content-Type': contentType },
    }).formData()
  } catch (e) {
    if (e instanceof PublishError && e.status === 413) return err(e.message, 413)
    return err('Could not read the upload', 400)
  }
}

function failure(e: unknown): Response {
  if (e instanceof ValidationError) return err(e.message, 400)
  if (e instanceof PublishError) return err(e.message, e.status)
  throw e
}

async function createPost(request: Request, env: Env, email: string): Promise<Response> {
  if (!csrfOk(request, env)) return err('Forbidden', 403)
  const form = await readUpload(request)
  if (form instanceof Response) return form
  try {
    const post = await parseUpload(form)
    return json(await publishPost(env.BLOG_BUCKET, post, email, env.PUBLIC_SITE_URL), 201)
  } catch (e) {
    return failure(e)
  }
}

async function updatePost(request: Request, env: Env, email: string, slug: string): Promise<Response> {
  if (!csrfOk(request, env)) return err('Forbidden', 403)
  const form = await readUpload(request)
  if (form instanceof Response) return form
  try {
    const edit = await parseEdit(form)
    return json(await editPost(env.BLOG_BUCKET, slug, edit, email, env.PUBLIC_SITE_URL), 200)
  } catch (e) {
    return failure(e)
  }
}

const MAX_DELETE_BODY = 1024

async function removePost(request: Request, env: Env, email: string, slug: string): Promise<Response> {
  if (!csrfOk(request, env)) return err('Forbidden', 403)
  const tooLong = checkLength(request, MAX_DELETE_BODY, 'Request is too large')
  if (tooLong) return tooLong
  if (!/^application\/json\s*(?:;|$)/i.test(request.headers.get('Content-Type') ?? '') || !request.body) {
    return err('Request must be JSON', 400)
  }
  let body: unknown
  try {
    body = JSON.parse(await new Response(limitStream(request.body, MAX_DELETE_BODY)).text())
  } catch (e) {
    if (e instanceof PublishError && e.status === 413) return err(e.message, 413)
    return err('Request must be JSON', 400)
  }
  const keys = typeof body === 'object' && body !== null && !Array.isArray(body) ? Object.keys(body) : []
  if (keys.length !== 1 || keys[0] !== 'confirm' || (body as { confirm?: unknown }).confirm !== slug) {
    return err('Confirmation does not match this post', 400)
  }
  try {
    return json(await deletePost(env.BLOG_BUCKET, slug, email), 200)
  } catch (e) {
    return failure(e)
  }
}

const SLUG_ROUTE = /^\/api\/posts\/([^/]+)$/

async function postRoute(request: Request, env: Env, email: string, segment: string): Promise<Response> {
  const slug = parsePathSlug(segment)
  if (slug === null) return err('Not found', 404)
  switch (request.method) {
    case 'GET':
      try {
        return json(await getPost(env.BLOG_BUCKET, slug), 200)
      } catch (e) {
        return failure(e)
      }
    case 'PUT':
      return updatePost(request, env, email, slug)
    case 'DELETE':
      return removePost(request, env, email, slug)
    default:
      return err('Method not allowed', 405, { Allow: 'GET, PUT, DELETE' })
  }
}

/** All the logic, with the key set injectable so tests can use a local JWKS. */
export async function handleRequest(request: Request, env: Env, keySet: () => JWTVerifyGetKey): Promise<Response> {
  try {
    const { pathname } = new URL(request.url)
    if (pathname !== '/api' && !pathname.startsWith('/api/')) return err('Not found', 404)

    // Auth first, before anything else and before the body is touched.
    const auth = await verifyAccess(request, env, keyIfConfigured(env, keySet))
    if (!auth.ok) return err(auth.error, auth.status)

    if (pathname === '/api/me') {
      if (request.method !== 'GET') return err('Method not allowed', 405, { Allow: 'GET' })
      return json({ email: auth.email }, 200)
    }
    if (pathname === '/api/posts') {
      if (request.method === 'GET') return json(await listPosts(env.BLOG_BUCKET), 200)
      if (request.method !== 'POST') return err('Method not allowed', 405, { Allow: 'GET, POST' })
      return await createPost(request, env, auth.email)
    }
    const m = SLUG_ROUTE.exec(pathname)
    if (m) return await postRoute(request, env, auth.email, m[1] as string)
    return err('Not found', 404)
  } catch (e) {
    // Log the error type and message only; never request contents or tokens.
    console.error('unhandled error:', e instanceof Error ? `${e.name}: ${e.message}`.slice(0, 300) : 'unknown')
    return err('Something went wrong', 500)
  }
}

// The key set is created lazily so a misconfigured Worker (placeholder domain)
// never tries to build a JWKS URL; verifyAccess rejects it first.
function keyIfConfigured(_env: Env, keySet: () => JWTVerifyGetKey): JWTVerifyGetKey {
  let cached: JWTVerifyGetKey | undefined
  return (header, token) => {
    cached ??= keySet()
    return cached(header, token)
  }
}

export default {
  fetch(request: Request, env: Env): Promise<Response> {
    return handleRequest(request, env, () => getRemoteKeySet(env))
  },
} satisfies ExportedHandler<Env>
