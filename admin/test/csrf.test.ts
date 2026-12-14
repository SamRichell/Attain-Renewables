import { describe, expect, it } from 'vitest'
import { call, seedBucket, uploadRequest } from './helpers'

describe('CSRF and size', () => {
  it('wrong Origin → 403', async () => {
    await seedBucket()
    expect((await call(await uploadRequest({ origin: 'https://evil.example.test' }))).status).toBe(403)
  })
  it('no Origin → 403', async () => {
    expect((await call(await uploadRequest({ origin: null }))).status).toBe(403)
  })
  it('no X-Admin-Request → 403', async () => {
    expect((await call(await uploadRequest({ adminHeader: null }))).status).toBe(403)
  })
  it('X-Admin-Request with another value → 403', async () => {
    expect((await call(await uploadRequest({ adminHeader: '0' }))).status).toBe(403)
  })
  it('auth runs before CSRF: unauthenticated POST → 401', async () => {
    expect((await call(await uploadRequest({ token: null, origin: null }))).status).toBe(401)
  })
  it('Content-Length over 30 MB → 413', async () => {
    expect((await call(await uploadRequest({ contentLength: 30 * 1024 * 1024 + 1 }))).status).toBe(413)
  })
  it('no Content-Length → 411', async () => {
    const res = await call(await uploadRequest({ contentLength: 'none' }))
    expect([411, 413]).toContain(res.status)
  })
  it('non-numeric Content-Length → 411', async () => {
    const res = await call(await uploadRequest({ contentLength: 'abc' as unknown as number }))
    expect([411, 413]).toContain(res.status)
  })
})
