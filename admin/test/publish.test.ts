import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ADMIN, call, makeEnv, seedBucket, uploadRequest } from './helpers'

interface Post {
  title: string
  slug: string
  date: string
  blocks: { type: string; src?: string; alt?: string; caption?: string; text?: string }[]
  [k: string]: unknown
}

beforeEach(async () => {
  await seedBucket()
})

describe('publishing', () => {
  it('happy path writes every object with the right metadata', async () => {
    const bucket = await seedBucket()
    const res = await call(await uploadRequest())
    expect(res.status).toBe(201)
    expect(await res.json()).toEqual({
      slug: 'solar-panels-explained',
      url: 'https://www.example.test/blog/solar-panels-explained',
    })

    // post JSON
    const postObj = await bucket.get('blog/posts/solar-panels-explained.json')
    expect(postObj).not.toBeNull()
    expect(postObj!.httpMetadata?.contentType).toBe('application/json')
    expect(postObj!.httpMetadata?.cacheControl).toBe('public, max-age=60')
    expect(postObj!.customMetadata?.createdBy).toBe(ADMIN)
    expect(Date.parse(postObj!.customMetadata?.createdAt ?? '')).not.toBeNaN()
    const raw = await postObj!.text()
    const post = JSON.parse(raw) as Post
    expect(Object.keys(post).sort()).toEqual(['blocks', 'date', 'slug', 'title'])
    expect('content' in post).toBe(false)
    expect(raw).not.toContain('@')
    expect(raw).not.toContain(ADMIN)
    expect(post.blocks[0]).toEqual({ type: 'text', text: 'First paragraph.' })
    const img = post.blocks[1]!
    expect(img.src).toMatch(/^solar-panels-explained\/0-[0-9a-f]{8}\.png$/)
    expect(img.alt).toBe('A panel')
    expect(img.caption).toBe('Roof')

    // images
    const imgObj = await bucket.get(`blog/images/${img.src}`)
    expect(imgObj!.httpMetadata?.contentType).toBe('image/png')
    const cover = await bucket.get('blog/images/solar-panels-explained')
    expect(cover!.httpMetadata?.contentType).toBe('image/jpeg')

    // index
    const index = (await (await bucket.get('blog/index.json'))!.json()) as Record<string, unknown>[]
    expect(index).toHaveLength(2)
    expect(index[1]).toEqual({
      id: 8,
      title: 'Solar Panels Explained',
      slug: 'solar-panels-explained',
      date: '04-05-2026',
      excerpt: 'How solar panels work.',
      image: 'solar-panels-explained',
    })
    expect((await bucket.get('blog/index.json'))!.httpMetadata?.contentType).toBe('application/json')
  })

  it('duplicate slug (post exists) → 409', async () => {
    const bucket = await seedBucket()
    await bucket.put('blog/posts/solar-panels-explained.json', '{}')
    const before = (await bucket.list()).objects.length
    const res = await call(await uploadRequest())
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual({ error: 'A post with this title already exists' })
    expect((await bucket.list()).objects.length).toBe(before)
  })

  it('duplicate slug (already in index.json) → 409', async () => {
    await seedBucket([{ id: 1, title: 'x', slug: 'solar-panels-explained', date: '01-01-2026', excerpt: 'x', image: 'x' }])
    expect((await call(await uploadRequest())).status).toBe(409)
  })

  it('publishing the same post twice → second is 409 and the first is untouched', async () => {
    const bucket = await seedBucket()
    expect((await call(await uploadRequest())).status).toBe(201)
    const first = await (await bucket.get('blog/posts/solar-panels-explained.json'))!.text()
    expect((await call(await uploadRequest())).status).toBe(409)
    expect(await (await bucket.get('blog/posts/solar-panels-explained.json'))!.text()).toBe(first)
  })

  it('assigns max id + 1 even when ids are not sequential', async () => {
    const bucket = await seedBucket([{ id: 3 }, { id: 41 }, { id: 5 }])
    expect((await call(await uploadRequest())).status).toBe(201)
    const index = (await (await bucket.get('blog/index.json'))!.json()) as { id: number }[]
    expect(index.at(-1)!.id).toBe(42)
  })

  it('a failure partway deletes the objects created so far', async () => {
    const real = await seedBucket()
    const flaky = new Proxy(real, {
      get(target, prop) {
        if (prop === 'put') {
          return (key: string, ...rest: unknown[]) => {
            if (key.startsWith('blog/posts/')) throw new Error('simulated R2 failure')
            return (target.put as (...a: unknown[]) => unknown)(key, ...rest)
          }
        }
        const v = Reflect.get(target, prop, target)
        return typeof v === 'function' ? v.bind(target) : v
      },
    })
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const res = await call(await uploadRequest(), makeEnv({ BLOG_BUCKET: flaky }))
    errSpy.mockRestore()
    expect(res.status).toBe(500)
    expect(await res.json()).toEqual({ error: 'Something went wrong' })
    const keys = (await real.list()).objects.map((o) => o.key)
    expect(keys).toEqual(['blog/index.json'])
    const index = (await (await real.get('blog/index.json'))!.json()) as unknown[]
    expect(index).toHaveLength(1)
  })

  it('a failed index update also removes the post and images', async () => {
    const real = await seedBucket()
    const flaky = new Proxy(real, {
      get(target, prop) {
        if (prop === 'put') {
          return (key: string, ...rest: unknown[]) => {
            if (key === 'blog/index.json') throw new Error('simulated index failure')
            return (target.put as (...a: unknown[]) => unknown)(key, ...rest)
          }
        }
        const v = Reflect.get(target, prop, target)
        return typeof v === 'function' ? v.bind(target) : v
      },
    })
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const res = await call(await uploadRequest(), makeEnv({ BLOG_BUCKET: flaky }))
    errSpy.mockRestore()
    expect(res.status).toBe(500)
    expect((await real.list()).objects.map((o) => o.key)).toEqual(['blog/index.json'])
  })

  it('index precondition failure retries, then gives 409 and cleans up', async () => {
    const real = await seedBucket()
    const racing = new Proxy(real, {
      get(target, prop) {
        if (prop === 'put') {
          return async (key: string, ...rest: unknown[]) => {
            if (key === 'blog/index.json') {
              // Someone else changes the index first, so the etag no longer matches.
              await target.put('blog/index.json', JSON.stringify([{ id: Math.random(), slug: 'other' }]))
            }
            return (target.put as (...a: unknown[]) => unknown)(key, ...rest)
          }
        }
        const v = Reflect.get(target, prop, target)
        return typeof v === 'function' ? v.bind(target) : v
      },
    })
    const res = await call(await uploadRequest(), makeEnv({ BLOG_BUCKET: racing }))
    expect(res.status).toBe(409)
    const keys = (await real.list()).objects.map((o) => o.key)
    expect(keys).toEqual(['blog/index.json'])
  })

  it('missing index.json fails closed without writing anything', async () => {
    const bucket = await seedBucket()
    await bucket.delete('blog/index.json')
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const res = await call(await uploadRequest())
    errSpy.mockRestore()
    expect(res.status).toBe(500)
    expect((await bucket.list()).objects).toHaveLength(0)
  })

  it('logs one published line and no email in the response', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    const res = await call(await uploadRequest())
    expect(log).toHaveBeenCalledWith(`published solar-panels-explained by ${ADMIN}`)
    log.mockRestore()
    expect(await res.text()).not.toContain(ADMIN)
  })
})
