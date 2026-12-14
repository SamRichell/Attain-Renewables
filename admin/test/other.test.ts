import { describe, expect, it } from 'vitest'
import { CSP } from '../worker/index'
import { call, get, makeEnv, ORIGIN, seedBucket, signToken, uploadRequest } from './helpers'

const REQUIRED = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'strict-transport-security': 'max-age=31536000; includeSubDomains',
  'content-security-policy': CSP,
}

function expectHeaders(res: Response) {
  for (const [k, v] of Object.entries(REQUIRED)) expect(res.headers.get(k)).toBe(v)
}

describe('other', () => {
  it('GET /api/nope → 404 (signed in)', async () => {
    expect((await get('/api/nope', await signToken())).status).toBe(404)
  })
  it('unauthenticated unknown route does not reveal routes → 401', async () => {
    expect((await get('/api/nope')).status).toBe(401)
  })
  it('wrong method on a known path → 405', async () => {
    const token = await signToken()
    expect((await call(new Request(`${ORIGIN}/api/me`, { method: 'POST', headers: { 'Cf-Access-Jwt-Assertion': token } }))).status).toBe(405)
    expect((await get('/api/posts', token)).status).toBe(405)
  })
  it('there are no edit or delete endpoints', async () => {
    const token = await signToken()
    for (const method of ['PUT', 'PATCH', 'DELETE']) {
      const res = await call(new Request(`${ORIGIN}/api/posts/some-slug`, { method, headers: { 'Cf-Access-Jwt-Assertion': token } }))
      expect(res.status).toBe(404)
    }
  })

  it('every response carries the security headers', async () => {
    await seedBucket()
    const token = await signToken()
    const responses = [
      await get('/api/me'), // 401
      await get('/api/me', token), // 200
      await get('/api/me', await signToken({ email: 'x@example.test' })), // 403
      await get('/api/me', token, makeEnv({ ALLOWED_EMAILS: '' })), // 500
      await get('/api/nope', token), // 404
      await get('/api/posts', token), // 405
      await call(await uploadRequest({ origin: null })), // 403 CSRF
      await call(await uploadRequest({ contentLength: 31 * 1024 * 1024 })), // 413
      await call(await uploadRequest({ rawMeta: '{' })), // 400
      await call(await uploadRequest()), // 201
      await call(await uploadRequest()), // 409
    ]
    expect(responses.map((r) => r.status)).toEqual([401, 200, 403, 500, 404, 405, 403, 413, 400, 201, 409])
    for (const r of responses) expectHeaders(r)
  })

  it('an unexpected error returns a generic 500 with no details', async () => {
    const token = await signToken()
    const broken = makeEnv({ BLOG_BUCKET: {} as R2Bucket })
    const req = await uploadRequest({ token })
    const res = await call(req, broken)
    expect(res.status).toBe(500)
    expect(await res.text()).toBe('{"error":"Something went wrong"}')
  })
})
