import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ADMIN, JPG, PNG, WEBP, GIF, allKeys, call, editRequest, makeEnv, seedBucket, seedPost, type EditOptions } from './helpers'

const OTHER = 'other@example.test'

beforeEach(async () => {
  await seedBucket()
})

type B = Record<string, unknown>
const text = (t: string): B => ({ type: 'text', text: t })
const keep = (src: string, alt = 'kept alt', caption?: string): B =>
  caption === undefined ? { type: 'image', existing: src, alt } : { type: 'image', existing: src, alt, caption }
const meta = (version: string, blocks: B[], extra: B = {}) => ({
  version,
  title: 'Edited title',
  date: '05-06-2026',
  excerpt: 'Edited excerpt',
  blocks,
  ...extra,
})

async function setup(opts: Parameters<typeof seedPost>[1] = {}) {
  const bucket = await seedBucket()
  const seeded = await seedPost(bucket, opts)
  return { bucket, ...seeded }
}
const put = async (slug: string, o: EditOptions, env = makeEnv()) => call(await editRequest(slug, o), env)

describe('edit validation', () => {
  it('stale version → 409, nothing written', async () => {
    const { bucket, imgs } = await setup()
    const before = await allKeys(bucket)
    const res = await put('solar', {
      meta: meta('"stale"', [text('a'), keep(imgs[0]!), text('b')]),
    })
    expect(res.status).toBe(409)
    expect(((await res.json()) as { error: string }).error).toContain('Reload')
    expect(await allKeys(bucket)).toEqual(before)
  })

  it('a missing post → 404', async () => {
    const bucket = await seedBucket()
    const before = await allKeys(bucket)
    expect((await put('ghost', { meta: meta('x', [text('a')]) })).status).toBe(404)
    expect(await allKeys(bucket)).toEqual(before)
  })

  const forged = (slug: string) => [
    ['another post\'s image', 'other/0-aaaaaaaa.png'],
    ['a ../ path', `${slug}/../other/0-aaaaaaaa.png`],
    ['an absolute URL', 'https://evil.example.test/x.png'],
    ['a blog/ key', `blog/images/${slug}/0-aaaaaaaa.png`],
    ['the cover key', slug],
    ['a not-yet-existing image in this post', `${slug}/9-deadbeef.png`],
    ['a leading slash', `/${slug}/0-aaaaaaaa.png`],
  ]
  it.each(forged('solar'))('`existing` that is %s → 400, nothing written', async (_n, src) => {
    const { bucket, version } = await (async () => {
      const s = await setup()
      await seedPost(s.bucket, { slug: 'other' })
      return { bucket: s.bucket, version: (await s.bucket.head('blog/posts/solar.json'))!.etag }
    })()
    const before = await allKeys(bucket)
    const res = await put('solar', { meta: meta(version, [text('a'), keep(src), text('b')]) })
    expect(res.status).toBe(400)
    expect(await allKeys(bucket)).toEqual(before)
  })

  it('the same `existing` used twice → 400', async () => {
    const { etag, imgs } = await setup()
    const res = await put('solar', { meta: meta(etag, [text('a'), keep(imgs[0]!), text('b'), keep(imgs[0]!), text('c')]) })
    expect(res.status).toBe(400)
  })

  it('both `file` and `existing` on one block → 400; neither → 400', async () => {
    const { etag, imgs } = await setup()
    const both = { type: 'image', existing: imgs[0], file: 'img0', alt: 'x' }
    const r1 = await put('solar', { meta: meta(etag, [text('a'), both, text('b')]), files: { img0: { bytes: PNG() } } })
    expect(r1.status).toBe(400)
    const r2 = await put('solar', { meta: meta(etag, [text('a'), { type: 'image', alt: 'x' }, text('b')]) })
    expect(r2.status).toBe(400)
  })

  it('a legacy post has no existing images, so any `existing` → 400', async () => {
    const { etag } = await setup({ slug: 'old-one', legacy: true })
    const res = await put('old-one', { meta: meta(etag, [text('a'), keep('old-one/0-aaaaaaaa.png'), text('b')]) })
    expect(res.status).toBe(400)
  })

  it('missing or oversized version → 400', async () => {
    await setup()
    for (const v of [undefined, '', 'x'.repeat(201), 5]) {
      const m = meta('v', [text('a')]) as Record<string, unknown>
      m.version = v
      expect((await put('solar', { meta: m })).status).toBe(400)
    }
  })

  it('unknown form field, unknown meta key, unknown block key, duplicate field → 400', async () => {
    const { etag } = await setup()
    const ok = meta(etag, [text('a')])
    expect((await put('solar', { meta: ok, extraFields: { sneaky: '1' } })).status).toBe(400)
    expect((await put('solar', { meta: { ...ok, slug: 'changed' } })).status).toBe(400)
    expect((await put('solar', { meta: meta(etag, [{ type: 'text', text: 'a', html: '<b>' }]) })).status).toBe(400)
    expect((await put('solar', { meta: ok, extraFields: { meta: JSON.stringify(ok) } })).status).toBe(400)
  })

  it('the shared rules still apply: first/last text, adjacent images, bad date, magic bytes, size, count', async () => {
    const { etag, imgs } = await setup()
    const img = (n: number): B => ({ type: 'image', file: `img${n}`, alt: 'x' })
    const files = { img0: { bytes: PNG() }, img1: { bytes: PNG() } }
    expect((await put('solar', { meta: meta(etag, [keep(imgs[0]!), text('b')]) })).status).toBe(400)
    expect((await put('solar', { meta: meta(etag, [text('a'), keep(imgs[0]!)]) })).status).toBe(400)
    expect((await put('solar', { meta: meta(etag, [text('a'), keep(imgs[0]!), img(0), text('b')]), files })).status).toBe(400)
    expect((await put('solar', { meta: meta(etag, [text('a')], { date: '31-02-2026' }) })).status).toBe(400)
    expect((await put('solar', { meta: meta(etag, [text('a'), img(0), text('b')]), files: { img0: { bytes: GIF() } } })).status).toBe(400)
    expect((await put('solar', { meta: meta(etag, [text('a'), img(0), text('b')]), files: { img0: { bytes: new Uint8Array(5 * 1024 * 1024 + 1).fill(1).map((_, i) => (i < 3 ? [0xff, 0xd8, 0xff][i]! : 1)) } } })).status).toBe(400)
    expect((await put('solar', { meta: meta(etag, [text('a')], { title: '' }) })).status).toBe(400)
    expect((await put('solar', { meta: meta(etag, [text('a'), img(0), text('b')]), files: { ...files } })).status).toBe(400) // img1 unused
    // an unreferenced cover that is not an image
    expect((await put('solar', { meta: meta(etag, [text('a')]), files: { cover: { bytes: GIF() } } })).status).toBe(400)
  })

  it('more than 20 images in total (existing plus new) → 400', async () => {
    const srcs = Array.from({ length: 19 }, (_, i) => `solar/${i}-aaaaaaa${(i % 10).toString()}.png`)
    const { etag } = await setup({ images: srcs })
    const blocks: B[] = [text('t')]
    for (const s of srcs) blocks.push(keep(s), text('t'))
    blocks.push({ type: 'image', file: 'img0', alt: 'new' }, text('t'), { type: 'image', file: 'img1', alt: 'new2' }, text('t'))
    const res = await put('solar', { meta: meta(etag, blocks), files: { img0: { bytes: PNG() }, img1: { bytes: PNG() } } })
    expect(res.status).toBe(400)
  })

  it('edit errors carry the security headers', async () => {
    await setup()
    const res = await put('solar', { meta: { nope: 1 } })
    expect(res.status).toBe(400)
    expect(res.headers.get('x-content-type-options')).toBe('nosniff')
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(res.headers.get('content-security-policy')).toContain('https://cdn.attainrenewables.com')
  })
})

describe('editing', () => {
  it('happy path: new images create-only, removed images to trash, kept stay, no content/email, metadata, index', async () => {
    const { bucket, imgs, etag } = await setup()
    const [png, jpg] = imgs as [string, string]
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    const res = await put(
      'solar',
      {
        meta: meta(etag, [
          text('New intro'),
          { type: 'image', file: 'img0', alt: 'fresh', caption: 'Fresh cap' },
          text('Middle'),
          keep(jpg, 'changed alt', 'changed cap'),
          text('End'),
        ]),
        files: { img0: { bytes: WEBP(), type: 'image/jpeg' } },
      },
      makeEnv(),
    )
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ slug: 'solar', url: 'https://www.example.test/blog/solar' })
    expect(log).toHaveBeenCalledWith(`edited solar by ${ADMIN}`)
    log.mockRestore()

    const obj = (await bucket.get('blog/posts/solar.json'))!
    const raw = await obj.text()
    const post = JSON.parse(raw) as { blocks: B[]; [k: string]: unknown }
    expect(Object.keys(post).sort()).toEqual(['blocks', 'date', 'slug', 'title'])
    expect(post.title).toBe('Edited title')
    expect(post.date).toBe('05-06-2026')
    expect(post.slug).toBe('solar')
    expect('content' in post).toBe(false)
    expect(raw).not.toContain('@')
    expect(obj.httpMetadata?.contentType).toBe('application/json')
    expect(obj.httpMetadata?.cacheControl).toBe('public, max-age=60')
    expect(obj.customMetadata?.createdBy).toBe('creator@example.test')
    expect(obj.customMetadata?.createdAt).toBe('2026-01-01T00:00:00.000Z')
    expect(obj.customMetadata?.updatedBy).toBe(ADMIN)
    expect(Date.parse(obj.customMetadata?.updatedAt ?? '')).not.toBeNaN()

    const newImg = post.blocks[1] as { src: string; alt: string; caption: string }
    expect(newImg.src).toMatch(/^solar\/0-[0-9a-f]{8}\.webp$/)
    expect(newImg.alt).toBe('fresh')
    expect((await bucket.get(`blog/images/${newImg.src}`))!.httpMetadata?.contentType).toBe('image/webp') // sniffed, not the browser's type
    expect(post.blocks[3]).toEqual({ type: 'image', src: jpg, alt: 'changed alt', caption: 'changed cap' })

    // kept image untouched; removed image moved to trash
    expect(await bucket.head(`blog/images/${jpg}`)).not.toBeNull()
    expect(await bucket.head(`blog/images/${png}`)).toBeNull()
    const trash = await allKeys(bucket, 'trash/')
    expect(trash).toHaveLength(1)
    expect(trash[0]).toMatch(new RegExp(`^trash/solar-\\d+-[0-9a-f]{16}/images/${png.replace('/', '\\/').replace('.', '\\.')}$`))
    const t = (await bucket.get(trash[0]!))!
    expect(t.httpMetadata?.contentType).toBe('image/png')
    expect(t.customMetadata?.deletedBy).toBe(ADMIN)

    // cover kept
    expect(await bucket.head('blog/images/solar')).not.toBeNull()
    expect(await allKeys(bucket, 'trash/')).not.toContain('images/solar')

    // index: same id and image, new text
    const index = (await (await bucket.get('blog/index.json'))!.json()) as B[]
    expect(index).toHaveLength(2)
    expect(index[1]).toEqual({ id: 8, title: 'Edited title', slug: 'solar', date: '05-06-2026', excerpt: 'Edited excerpt', image: 'solar' })
    expect(index[0]!.slug).toBe('old')
  })

  it('new images use create-only puts (never overwrite)', async () => {
    const { bucket, etag } = await setup()
    const seen: unknown[] = []
    const spy = new Proxy(bucket, {
      get(t, p) {
        const v = Reflect.get(t, p, t)
        if (p === 'put') {
          return (key: string, val: unknown, opts?: R2PutOptions) => {
            if (key.startsWith('blog/images/solar/')) seen.push(opts?.onlyIf)
            return (v as (...a: unknown[]) => unknown).call(t, key, val, opts)
          }
        }
        return typeof v === 'function' ? v.bind(t) : v
      },
    })
    const res = await put(
      'solar',
      { meta: meta(etag, [text('a'), { type: 'image', file: 'img0', alt: 'x' }, text('b')]), files: { img0: { bytes: PNG() } } },
      makeEnv({ BLOG_BUCKET: spy }),
    )
    expect(res.status).toBe(200)
    expect(seen).toEqual([{ etagDoesNotMatch: '*' }])
  })

  it('removing every image moves them all to trash and keeps nothing', async () => {
    const { bucket, imgs, etag } = await setup()
    expect((await put('solar', { meta: meta(etag, [text('only text')]) })).status).toBe(200)
    expect(await allKeys(bucket, 'blog/images/solar/')).toEqual([])
    expect((await allKeys(bucket, 'trash/')).length).toBe(imgs.length)
  })

  it('only images of this post are ever trashed; prefix neighbours stay', async () => {
    const { bucket, etag } = await setup()
    await seedPost(bucket, { slug: 'solar-panels' })
    expect((await put('solar', { meta: meta(etag, [text('x')]) })).status).toBe(200)
    expect((await allKeys(bucket, 'blog/images/solar-panels/')).length).toBe(2)
    expect((await allKeys(bucket, 'trash/')).every((k) => !k.includes('solar-panels'))).toBe(true)
  })

  it('replacing the cover keeps the old cover in trash and writes the new one with its sniffed type', async () => {
    const { bucket, imgs, etag } = await setup()
    const res = await put('solar', {
      meta: meta(etag, [text('a'), keep(imgs[0]!), text('b'), keep(imgs[1]!), text('c')]),
      files: { cover: { bytes: PNG(), type: 'image/jpeg' } },
    })
    expect(res.status).toBe(200)
    const cover = (await bucket.get('blog/images/solar'))!
    expect(cover.httpMetadata?.contentType).toBe('image/png')
    const trash = await allKeys(bucket, 'trash/')
    expect(trash).toHaveLength(1)
    expect(trash[0]).toMatch(/\/images\/solar$/)
    const old = (await bucket.get(trash[0]!))!
    expect(old.httpMetadata?.contentType).toBe('image/jpeg')
    expect(new Uint8Array(await old.arrayBuffer())).toEqual(JPG())
    expect(old.customMetadata?.deletedBy).toBe(ADMIN)
  })

  it('a cover that changes between archive and replace is not overwritten', async () => {
    const { bucket, imgs, etag } = await setup()
    const racing = new Proxy(bucket, {
      get(t, p) {
        const v = Reflect.get(t, p, t)
        if (p === 'put') {
          return async (key: string, ...rest: unknown[]) => {
            if (key === 'blog/images/solar') await t.put(key, new Uint8Array([0xff, 0xd8, 0xff, 9]))
            return (v as (...a: unknown[]) => unknown).call(t, key, ...rest)
          }
        }
        return typeof v === 'function' ? v.bind(t) : v
      },
    })
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const res = await put(
      'solar',
      { meta: meta(etag, [text('a'), keep(imgs[0]!), text('b'), keep(imgs[1]!), text('c')]), files: { cover: { bytes: PNG() } } },
      makeEnv({ BLOG_BUCKET: racing }),
    )
    errSpy.mockRestore()
    expect(res.status).toBe(500)
    expect((await bucket.get('blog/images/solar'))!.httpMetadata?.contentType).not.toBe('image/png')
  })

  it('without a cover field the cover is kept as it was', async () => {
    const { bucket, imgs, etag } = await setup()
    const before = new Uint8Array(await (await bucket.get('blog/images/solar'))!.arrayBuffer())
    await put('solar', { meta: meta(etag, [text('a'), keep(imgs[0]!), text('b'), keep(imgs[1]!), text('c')]) })
    expect(new Uint8Array(await (await bucket.get('blog/images/solar'))!.arrayBuffer())).toEqual(before)
  })

  it('editing a legacy post writes blocks and drops content; the cover stays', async () => {
    const { bucket, etag } = await setup({ slug: 'old-one', legacy: true })
    const res = await put('old-one', {
      meta: meta(etag, [text('Hello'), { type: 'image', file: 'img0', alt: 'new pic' }, text('World')]),
      files: { img0: { bytes: JPG() } },
    })
    expect(res.status).toBe(200)
    const raw = await (await bucket.get('blog/posts/old-one.json'))!.text()
    const post = JSON.parse(raw) as B
    expect('content' in post).toBe(false)
    expect(raw).not.toContain('<p>')
    expect(Object.keys(post).sort()).toEqual(['blocks', 'date', 'slug', 'title'])
    expect((post.blocks as B[]).length).toBe(3)
    expect(await bucket.head('blog/images/old-one')).not.toBeNull()
    expect(await allKeys(bucket, 'trash/')).toEqual([])
    const entry = ((await (await bucket.get('blog/index.json'))!.json()) as B[]).find((e) => e.slug === 'old-one')
    expect(entry).toMatchObject({ title: 'Edited title', excerpt: 'Edited excerpt', image: 'old-one' })
  })

  it('a post missing from the index is added back with the next id', async () => {
    const { bucket, etag } = await setup()
    await bucket.put('blog/index.json', JSON.stringify([{ id: 3, slug: 'old', title: 'Old', date: '01-01-2026', excerpt: 'x', image: 'old' }]))
    expect((await put('solar', { meta: meta(etag, [text('a')]) })).status).toBe(200)
    const index = (await (await bucket.get('blog/index.json'))!.json()) as B[]
    expect(index.at(-1)).toEqual({ id: 4, title: 'Edited title', slug: 'solar', date: '05-06-2026', excerpt: 'Edited excerpt', image: 'solar' })
  })

  it('concurrent edit: the etag changes between GET and PUT → 409 and the other change survives', async () => {
    const { bucket, etag, imgs } = await setup()
    // someone else saves first
    const first = await put('solar', { meta: { ...meta(etag, [text('first writer'), keep(imgs[0]!), text('b'), keep(imgs[1]!), text('c')]), title: 'First' } })
    expect(first.status).toBe(200)
    const after = await (await bucket.get('blog/posts/solar.json'))!.text()
    const second = await put('solar', { meta: meta(etag, [text('second writer')]) }) // still holds the old version
    expect(second.status).toBe(409)
    expect(await (await bucket.get('blog/posts/solar.json'))!.text()).toBe(after)
  })

  it('a lost race on the post write (etag changes after the read) → 409 and new images cleaned up', async () => {
    const { bucket, etag, imgs } = await setup()
    const racing = new Proxy(bucket, {
      get(t, p) {
        const v = Reflect.get(t, p, t)
        if (p === 'put') {
          return async (key: string, ...rest: unknown[]) => {
            if (key === 'blog/posts/solar.json') await t.put(key, '{"title":"sneaky","slug":"solar","date":"01-01-2026","blocks":[]}')
            return (v as (...a: unknown[]) => unknown).call(t, key, ...rest)
          }
        }
        return typeof v === 'function' ? v.bind(t) : v
      },
    })
    const before = await allKeys(bucket)
    const res = await put(
      'solar',
      {
        meta: meta(etag, [text('a'), { type: 'image', file: 'img0', alt: 'n' }, text('b'), keep(imgs[0]!), text('c')]),
        files: { img0: { bytes: PNG() } },
      },
      makeEnv({ BLOG_BUCKET: racing }),
    )
    expect(res.status).toBe(409)
    expect(await allKeys(bucket)).toEqual(before) // new image gone, nothing trashed, old images untouched
  })

  it('a failure in the post JSON write → new images cleaned up, old objects untouched', async () => {
    const { bucket, etag, imgs } = await setup()
    const before = await allKeys(bucket)
    const postBefore = await (await bucket.get('blog/posts/solar.json'))!.text()
    const flaky = new Proxy(bucket, {
      get(t, p) {
        const v = Reflect.get(t, p, t)
        if (p === 'put') {
          return (key: string, ...rest: unknown[]) => {
            if (key === 'blog/posts/solar.json') throw new Error('simulated R2 failure')
            return (v as (...a: unknown[]) => unknown).call(t, key, ...rest)
          }
        }
        return typeof v === 'function' ? v.bind(t) : v
      },
    })
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const res = await put(
      'solar',
      {
        meta: meta(etag, [text('a'), { type: 'image', file: 'img0', alt: 'n' }, text('b'), keep(imgs[0]!), text('c')]),
        files: { img0: { bytes: PNG() }, cover: { bytes: PNG() } },
      },
      makeEnv({ BLOG_BUCKET: flaky }),
    )
    errSpy.mockRestore()
    expect(res.status).toBe(500)
    expect(await res.json()).toEqual({ error: 'Something went wrong' })
    expect(await allKeys(bucket)).toEqual(before)
    expect(await (await bucket.get('blog/posts/solar.json'))!.text()).toBe(postBefore)
    expect(new Uint8Array(await (await bucket.get('blog/images/solar'))!.arrayBuffer())).toEqual(JPG())
  })

  it('an image-trash failure after the save does not fail the edit', async () => {
    const { bucket, etag } = await setup()
    const flaky = new Proxy(bucket, {
      get(t, p) {
        const v = Reflect.get(t, p, t)
        if (p === 'put') {
          return (key: string, ...rest: unknown[]) => {
            if (key.startsWith('trash/')) throw new Error('simulated trash failure')
            return (v as (...a: unknown[]) => unknown).call(t, key, ...rest)
          }
        }
        return typeof v === 'function' ? v.bind(t) : v
      },
    })
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const res = await put('solar', { meta: meta(etag, [text('only')]) }, makeEnv({ BLOG_BUCKET: flaky }))
    errSpy.mockRestore()
    expect(res.status).toBe(200)
    expect(await bucket.head('blog/images/solar/0-aaaaaaaa.png')).not.toBeNull() // not deleted without a verified copy
  })

  it('a different admin can edit, and updatedBy records them while createdBy is preserved', async () => {
    const { bucket, etag } = await setup()
    const { signToken } = await import('./helpers')
    const res = await call(await editRequest('solar', { meta: meta(etag, [text('x')]), token: await signToken({ email: OTHER }) }))
    expect(res.status).toBe(200)
    const m = (await bucket.head('blog/posts/solar.json'))!.customMetadata
    expect(m?.updatedBy).toBe(OTHER)
    expect(m?.createdBy).toBe('creator@example.test')
  })

  it('PUT size rules match POST: > 30 MB → 413, no Content-Length → 411, non-multipart → 400', async () => {
    const { etag } = await setup()
    const m = meta(etag, [text('a')])
    expect((await put('solar', { meta: m, contentLength: 30 * 1024 * 1024 + 1 })).status).toBe(413)
    expect([411, 413]).toContain((await put('solar', { meta: m, contentLength: 'none' })).status)
    const { api } = await import('./helpers')
    expect((await call(await api('PUT', '/api/posts/solar', { body: '{}', contentType: 'application/json' }))).status).toBe(400)
  })

  it('every edit response carries the security headers', async () => {
    const { etag } = await setup()
    for (const res of [await put('solar', { meta: meta(etag, [text('ok')]) }), await put('solar', { meta: meta(etag, [text('stale')]) })]) {
      expect(res.headers.get('strict-transport-security')).toBe('max-age=31536000; includeSubDomains')
      expect(res.headers.get('referrer-policy')).toBe('no-referrer')
      expect(res.headers.get('x-content-type-options')).toBe('nosniff')
      expect(res.headers.get('cache-control')).toBe('no-store')
    }
  })
})
