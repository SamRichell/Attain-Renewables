import { beforeEach, describe, expect, it, vi } from 'vitest'
import { CSP } from '../worker/index'
import { allKeys, api, call, deleteRequest, get, makeEnv, ORIGIN, seedBucket, seedPost, signToken, ADMIN } from './helpers'

beforeEach(async () => {
  await seedBucket()
})

const SECURITY = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'strict-transport-security': 'max-age=31536000; includeSubDomains',
  'content-security-policy': CSP,
}
const expectHeaders = (res: Response) => {
  for (const [k, v] of Object.entries(SECURITY)) expect(res.headers.get(k)).toBe(v)
}

/** Records every write call, in order, while passing everything through. */
function recording(real: R2Bucket) {
  const log: string[] = []
  const proxy = new Proxy(real, {
    get(target, prop) {
      const v = Reflect.get(target, prop, target)
      if (prop === 'put' || prop === 'delete') {
        return (key: string, ...rest: unknown[]) => {
          log.push(`${String(prop)} ${key}`)
          return (v as (...a: unknown[]) => unknown).call(target, key, ...rest)
        }
      }
      return typeof v === 'function' ? v.bind(target) : v
    },
  })
  return { proxy, log }
}

describe('auth and CSRF on the new routes', () => {
  const routes: [string, string][] = [
    ['GET', '/api/posts'],
    ['GET', '/api/posts/solar'],
    ['PUT', '/api/posts/solar'],
    ['DELETE', '/api/posts/solar'],
  ]
  it.each(routes)('%s %s without a token → 401', async (method, path) => {
    const res = await call(await api(method, path, { token: null }))
    expect(res.status).toBe(401)
    expectHeaders(res)
  })
  it.each(routes)('%s %s with an email not on the list → 403', async (method, path) => {
    const res = await call(await api(method, path, { token: await signToken({ email: 'x@example.test' }) }))
    expect(res.status).toBe(403)
    expectHeaders(res)
  })
  it('auth runs before the slug check and before CSRF', async () => {
    expect((await call(await api('DELETE', '/api/posts/NOT_A_SLUG', { token: null, origin: null }))).status).toBe(401)
    expect((await call(await api('DELETE', '/api/posts/solar', { token: null, origin: null }))).status).toBe(401)
  })

  for (const method of ['PUT', 'DELETE']) {
    it(`${method} with the wrong Origin → 403`, async () => {
      const bucket = await seedBucket()
      await seedPost(bucket)
      const res = await call(await api(method, '/api/posts/solar', { origin: 'https://evil.example.test', body: '{}', contentType: 'application/json' }))
      expect(res.status).toBe(403)
    })
    it(`${method} with no Origin → 403`, async () => {
      expect((await call(await api(method, '/api/posts/solar', { origin: null, body: '{}', contentType: 'application/json' }))).status).toBe(403)
    })
    it(`${method} with no X-Admin-Request → 403`, async () => {
      expect((await call(await api(method, '/api/posts/solar', { adminHeader: null, body: '{}', contentType: 'application/json' }))).status).toBe(403)
    })
    it(`${method} with X-Admin-Request: 0 → 403`, async () => {
      expect((await call(await api(method, '/api/posts/solar', { adminHeader: '0', body: '{}', contentType: 'application/json' }))).status).toBe(403)
    })
  }

  it('GET routes need no CSRF headers', async () => {
    const bucket = await seedBucket()
    await seedPost(bucket)
    const token = await signToken()
    expect((await get('/api/posts', token)).status).toBe(200)
    expect((await get('/api/posts/solar', token)).status).toBe(200)
  })

  it('a wrong method on a post path → 405 with Allow', async () => {
    const res = await call(await api('PATCH', '/api/posts/solar'))
    expect(res.status).toBe(405)
    expect(res.headers.get('Allow')).toBe('GET, PUT, DELETE')
  })
})

describe('slug handling', () => {
  const bad = [
    '..%2F..%2Fx',
    'a/b',
    'UPPER',
    'a%2Fb',
    'a%2fb',
    '%2e%2e',
    'a%00b',
    '%E0%A4%A',
    'a_b',
    '-a',
    'a--b',
    'a'.repeat(101),
  ]
  it.each(bad)('GET/PUT/DELETE /api/posts/%s → 404 and nothing is read or written', async (seg) => {
    const real = await seedBucket()
    await seedPost(real)
    const before = await allKeys(real)
    const { proxy, log } = recording(real)
    const reads: string[] = []
    const spy = new Proxy(proxy, {
      get(t, p) {
        const v = Reflect.get(t, p, t)
        if (p === 'get' || p === 'head' || p === 'list') {
          return (...a: unknown[]) => {
            reads.push(`${String(p)} ${String(a[0])}`)
            return (v as (...x: unknown[]) => unknown)(...a)
          }
        }
        return typeof v === 'function' ? v.bind(t) : v
      },
    })
    const env = makeEnv({ BLOG_BUCKET: spy })
    for (const method of ['GET', 'PUT', 'DELETE']) {
      const res = await call(await api(method, `/api/posts/${seg}`, method === 'GET' ? {} : { body: '{"confirm":"x"}', contentType: 'application/json' }), env)
      expect(res.status).toBe(404)
      expectHeaders(res)
    }
    expect(log).toEqual([])
    expect(reads).toEqual([])
    expect(await allKeys(real)).toEqual(before)
  })
  it('a trailing slash or extra segment is not a post route', async () => {
    const token = await signToken()
    expect((await get('/api/posts/', token)).status).toBe(404)
    expect((await get('/api/posts/solar/', token)).status).toBe(404)
    expect((await get('/api/posts/solar/extra', token)).status).toBe(404)
  })
  it('a missing but well-formed slug → 404', async () => {
    expect((await get('/api/posts/nope', await signToken())).status).toBe(404)
  })
})

describe('GET /api/posts and /api/posts/:slug', () => {
  it('lists posts from the index with only the public fields', async () => {
    const bucket = await seedBucket()
    await seedPost(bucket)
    const res = await get('/api/posts', await signToken())
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual([
      { slug: 'old', title: 'Old', date: '01-01-2026', excerpt: 'x' },
      { slug: 'solar', title: 'Post solar', date: '01-02-2026', excerpt: 'Excerpt solar' },
    ])
  })
  it('a non-array index → 500', async () => {
    const bucket = await seedBucket()
    await bucket.put('blog/index.json', '{"not":"an array"}')
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const res = await get('/api/posts', await signToken())
    errSpy.mockRestore()
    expect(res.status).toBe(500)
    expect(await res.text()).toBe('{"error":"Something went wrong"}')
  })
  it('returns a blocks post with its version, excerpt and no emails', async () => {
    const bucket = await seedBucket()
    const { etag } = await seedPost(bucket)
    const res = await get('/api/posts/solar', await signToken())
    expect(res.status).toBe(200)
    const data = (await res.json()) as Record<string, unknown>
    expect(data.version).toBe(etag)
    expect(data.excerpt).toBe('Excerpt solar')
    expect(data.title).toBe('Post solar')
    expect(data.content).toBeUndefined()
    expect(data.blocks).toHaveLength(5)
    expect(JSON.stringify(data)).not.toContain('@')
    expectHeaders(res)
  })
  it('returns a legacy post as `content`, without blocks', async () => {
    const bucket = await seedBucket()
    await seedPost(bucket, { slug: 'legacy', legacy: true })
    const data = (await (await get('/api/posts/legacy', await signToken())).json()) as Record<string, unknown>
    expect(data.content).toBe('<p>Hello<br><br>World</p>')
    expect(data.blocks).toBeUndefined()
  })
})

describe('DELETE /api/posts/:slug', () => {
  it('missing or mismatched confirm → 400', async () => {
    const bucket = await seedBucket()
    await seedPost(bucket)
    const before = await allKeys(bucket)
    for (const body of ['{}', '{"confirm":"other"}', '{"confirm":1}', '{"confirm":"solar","x":1}', '[]', 'null']) {
      const res = await call(await api('DELETE', '/api/posts/solar', { body, contentType: 'application/json' }))
      expect(res.status).toBe(400)
    }
    expect(await allKeys(bucket)).toEqual(before)
  })
  it('non-JSON → 400', async () => {
    const bucket = await seedBucket()
    await seedPost(bucket)
    expect((await call(await api('DELETE', '/api/posts/solar', { body: '{"confirm":"solar"}', contentType: 'text/plain' }))).status).toBe(400)
    expect((await call(await api('DELETE', '/api/posts/solar', { body: 'not json', contentType: 'application/json' }))).status).toBe(400)
    expect((await call(await api('DELETE', '/api/posts/solar'))).status).toBe(411)
    expect(await bucket.head('blog/posts/solar.json')).not.toBeNull()
  })
  it('a body over 1 KB → 413', async () => {
    const bucket = await seedBucket()
    await seedPost(bucket)
    const big = JSON.stringify({ confirm: 'solar', pad: 'x'.repeat(2000) })
    expect((await call(await api('DELETE', '/api/posts/solar', { body: big, contentType: 'application/json' }))).status).toBe(413)
    // A lying Content-Length is caught by the capped read.
    const lying = await api('DELETE', '/api/posts/solar', { body: big, contentType: 'application/json', contentLength: 10 })
    expect((await call(lying)).status).toBe(413)
    expect(await bucket.head('blog/posts/solar.json')).not.toBeNull()
  })

  it('happy path: index first, then post, cover and every image (over one list page) go to trash', async () => {
    const real = await seedBucket()
    await seedPost(real)
    // More than one page of list results (R2 lists at most 1000 per page).
    const extra = 1005
    for (let i = 0; i < extra; i += 100) {
      await Promise.all(
        Array.from({ length: Math.min(100, extra - i) }, (_, j) =>
          real.put(`blog/images/solar/extra-${String(i + j).padStart(5, '0')}.png`, new Uint8Array([i + j & 255]), {
            httpMetadata: { contentType: 'image/png' },
          }),
        ),
      )
    }
    const { proxy, log } = recording(real)
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {})
    const res = await call(await deleteRequest('solar'), makeEnv({ BLOG_BUCKET: proxy }))
    expect(res.status).toBe(200)
    const text = await res.text()
    expect(JSON.parse(text)).toEqual({ slug: 'solar' })
    expect(text).not.toContain('trash')
    expect(logSpy).toHaveBeenCalledWith(expect.stringMatching(new RegExp(`^deleted solar by ${ADMIN} to trash/solar-\\d+-[0-9a-f]{16}$`)))
    logSpy.mockRestore()

    // index updated before anything moved
    expect(log[0]).toBe('put blog/index.json')
    expect(log.slice(1).every((l) => !l.startsWith('put blog/index.json'))).toBe(true)

    const index = (await (await real.get('blog/index.json'))!.json()) as { slug: string }[]
    expect(index.map((e) => e.slug)).toEqual(['old'])

    // originals gone
    expect(await real.head('blog/posts/solar.json')).toBeNull()
    expect(await real.head('blog/images/solar')).toBeNull()
    expect(await allKeys(real, 'blog/images/solar/')).toEqual([])

    // moved under trash/<slug>-<secs>-<16 hex>/ keeping relative keys and content types
    const trash = await allKeys(real, 'trash/')
    expect(trash).toHaveLength(1 + 1 + 2 + extra)
    const folder = /^trash\/solar-\d+-[0-9a-f]{16}\//.exec(trash[0]!)![0]
    expect(trash.every((k) => k.startsWith(folder))).toBe(true)
    const post = await real.get(`${folder}posts/solar.json`)
    expect(post!.httpMetadata?.contentType).toBe('application/json')
    expect(post!.customMetadata?.deletedBy).toBe(ADMIN)
    expect(post!.customMetadata?.createdBy).toBe('creator@example.test')
    expect(Date.parse(post!.customMetadata?.deletedAt ?? '')).not.toBeNaN()
    expect((await real.get(`${folder}images/solar`))!.httpMetadata?.contentType).toBe('image/jpeg')
    expect((await real.get(`${folder}images/solar/0-aaaaaaaa.png`))!.httpMetadata?.contentType).toBe('image/png')
    expect((await real.get(`${folder}images/solar/extra-01004.png`))!.httpMetadata?.contentType).toBe('image/png')
  }, 60_000)

  it('prefix safety: deleting `solar` leaves `solar-panels` untouched', async () => {
    const real = await seedBucket()
    await seedPost(real, { slug: 'solar' })
    await seedPost(real, { slug: 'solar-panels' })
    const before = await Promise.all(
      (await allKeys(real)).filter((k) => k.includes('solar-panels')).map(async (k) => [k, await (await real.get(k))!.text()]),
    )
    expect((await call(await deleteRequest('solar'))).status).toBe(200)
    const after = await Promise.all(
      (await allKeys(real)).filter((k) => k.includes('solar-panels') && !k.startsWith('trash/')).map(async (k) => [k, await (await real.get(k))!.text()]),
    )
    expect(after).toEqual(before)
    expect(await real.head('blog/posts/solar-panels.json')).not.toBeNull()
    expect(await real.head('blog/images/solar-panels')).not.toBeNull()
    expect((await allKeys(real, 'blog/images/solar-panels/')).length).toBe(2)
    expect((await allKeys(real, 'trash/')).some((k) => k.includes('solar-panels'))).toBe(false)
    const index = (await (await real.get('blog/index.json'))!.json()) as { slug: string }[]
    expect(index.map((e) => e.slug)).toEqual(['old', 'solar-panels'])
  })

  it('deleting a missing post → 404 and the index is unchanged', async () => {
    const real = await seedBucket()
    const before = await (await real.get('blog/index.json'))!.text()
    const { proxy, log } = recording(real)
    const res = await call(await deleteRequest('ghost'), makeEnv({ BLOG_BUCKET: proxy }))
    expect(res.status).toBe(404)
    expect(log).toEqual([])
    expect(await (await real.get('blog/index.json'))!.text()).toBe(before)
  })

  it('a slug missing from the index still gets deleted', async () => {
    const real = await seedBucket()
    await seedPost(real)
    await real.put('blog/index.json', '[]')
    expect((await call(await deleteRequest('solar'))).status).toBe(200)
    expect(await real.head('blog/posts/solar.json')).toBeNull()
  })

  it('a failed copy stops, keeps that original, and returns 500 (index already updated)', async () => {
    const real = await seedBucket()
    await seedPost(real)
    const flaky = new Proxy(real, {
      get(t, p) {
        const v = Reflect.get(t, p, t)
        if (p === 'put') {
          return (key: string, ...rest: unknown[]) => {
            if (key.includes('/images/solar/0-')) throw new Error('simulated copy failure')
            return (v as (...a: unknown[]) => unknown).call(t, key, ...rest)
          }
        }
        return typeof v === 'function' ? v.bind(t) : v
      },
    })
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const res = await call(await deleteRequest('solar'), makeEnv({ BLOG_BUCKET: flaky }))
    expect(errSpy).toHaveBeenCalled()
    errSpy.mockRestore()
    expect(res.status).toBe(500)
    expect(await res.text()).not.toContain('trash/')
    expect(await real.head('blog/images/solar/0-aaaaaaaa.png')).not.toBeNull() // original kept
    const index = (await (await real.get('blog/index.json'))!.json()) as { slug: string }[]
    expect(index.map((e) => e.slug)).toEqual(['old']) // already hidden
  })
})
