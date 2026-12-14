import { beforeEach, describe, expect, it } from 'vitest'
import { JPG, PNG, call, editRequest, goodFiles, goodMeta, get, seedBucket, seedPost, signToken, uploadRequest } from './helpers'

const URL1 = 'https://www.linkedin.com/posts/jane-doe_solar-activity-7174373769216001234-AbCd'
const SLUG = 'solar-panels-explained'
const textOnly = { blocks: [{ type: 'text', text: 'Only text.' }] }

beforeEach(async () => {
  await seedBucket()
})

const withSource = (source: unknown, extra: Record<string, unknown> = {}) => ({ ...goodMeta(), source, ...extra })
const stored = async (bucket: R2Bucket, slug = SLUG) =>
  JSON.parse(await (await bucket.get(`blog/posts/${slug}.json`))!.text()) as Record<string, unknown>

describe('create with source', () => {
  it('POST with source and no cover → 201, no cover object, index image is ""', async () => {
    const bucket = await seedBucket()
    const res = await call(
      await uploadRequest({
        meta: withSource({ type: 'linkedin', url: `${URL1}?utm_source=share#x` }, textOnly),
        files: {},
      }),
    )
    expect(res.status).toBe(201)
    expect(await bucket.head(`blog/images/${SLUG}`)).toBeNull()
    const post = await stored(bucket)
    expect(post.source).toEqual({ type: 'linkedin', url: URL1 }) // the normalised form, not the raw input
    expect(Object.keys(post).sort()).toEqual(['blocks', 'date', 'slug', 'source', 'title'])
    const index = (await (await bucket.get('blog/index.json'))!.json()) as Record<string, unknown>[]
    expect(index.at(-1)).toMatchObject({ slug: SLUG, image: '' })
  })

  it('POST with source and a cover keeps image: slug and writes the cover', async () => {
    const bucket = await seedBucket()
    const res = await call(await uploadRequest({ meta: withSource({ type: 'linkedin', url: URL1 }) }))
    expect(res.status).toBe(201)
    expect(await bucket.head(`blog/images/${SLUG}`)).not.toBeNull()
    const index = (await (await bucket.get('blog/index.json'))!.json()) as Record<string, unknown>[]
    expect(index.at(-1)).toMatchObject({ image: SLUG })
  })

  it('POST without source and without cover → 400, nothing written', async () => {
    const bucket = await seedBucket()
    const res = await call(await uploadRequest({ meta: { ...goodMeta(), ...textOnly }, files: {} }))
    expect(res.status).toBe(400)
    expect(((await res.json()) as { error: string }).error).toContain('Cover image')
    expect((await bucket.list()).objects.map((o) => o.key)).toEqual(['blog/index.json'])
  })

  it('an invalid source never makes the cover optional', async () => {
    const bucket = await seedBucket()
    const res = await call(
      await uploadRequest({ meta: withSource({ type: 'linkedin', url: 'https://evil.example/posts/x' }, textOnly), files: {} }),
    )
    expect(res.status).toBe(400)
    expect((await bucket.list()).objects.map((o) => o.key)).toEqual(['blog/index.json'])
  })

  it('a present-but-invalid cover is still rejected when source is valid', async () => {
    const res = await call(
      await uploadRequest({
        meta: withSource({ type: 'linkedin', url: URL1 }, textOnly),
        files: { cover: { bytes: new TextEncoder().encode('not an image') } },
      }),
    )
    expect(res.status).toBe(400)
  })

  it.each([
    ['an unknown key inside source', { type: 'linkedin', url: URL1, extra: 'x' }],
    ['a type other than linkedin', { type: 'twitter', url: URL1 }],
    ['no type', { url: URL1 }],
    ['no url', { type: 'linkedin' }],
    ['a non-string url', { type: 'linkedin', url: 5 }],
    ['a javascript: url', { type: 'linkedin', url: 'javascript:alert(1)' }],
    ['a non-LinkedIn host', { type: 'linkedin', url: 'https://www.linkedin.com.evil.com/posts/x' }],
    ['a profile link', { type: 'linkedin', url: 'https://www.linkedin.com/in/someone' }],
    ['null', null],
    ['a string', URL1],
    ['an array', [{ type: 'linkedin', url: URL1 }]],
  ])('%s → 400', async (_n, source) => {
    const bucket = await seedBucket()
    const res = await call(await uploadRequest({ meta: withSource(source) }))
    expect(res.status).toBe(400)
    expect((await bucket.list()).objects.map((o) => o.key)).toEqual(['blog/index.json'])
  })

  it('the URL error message is the friendly one', async () => {
    const res = await call(await uploadRequest({ meta: withSource({ type: 'linkedin', url: 'http://www.linkedin.com/posts/x' }) }))
    expect(((await res.json()) as { error: string }).error).toBe(
      'Link must be a LinkedIn post link (linkedin.com/posts/… or linkedin.com/feed/update/…)',
    )
  })

  it('publishing the same post with a source twice → second is 409', async () => {
    const m = withSource({ type: 'linkedin', url: URL1 })
    expect((await call(await uploadRequest({ meta: m }))).status).toBe(201)
    expect((await call(await uploadRequest({ meta: m, files: goodFiles() }))).status).toBe(409)
  })

  it('a picture can be both the cover and the article image', async () => {
    const bucket = await seedBucket()
    const res = await call(
      await uploadRequest({
        meta: withSource({ type: 'linkedin', url: URL1 }),
        files: { cover: { bytes: PNG() }, img0: { bytes: PNG() } },
      }),
    )
    expect(res.status).toBe(201)
    expect((await bucket.list({ prefix: `blog/images/${SLUG}` })).objects).toHaveLength(2)
  })
})

describe('edit with source', () => {
  const editMeta = (version: string, extra: Record<string, unknown> = {}) => ({
    version,
    title: 'Edited title',
    date: '05-06-2026',
    excerpt: 'Edited excerpt',
    blocks: [{ type: 'text', text: 'Edited.' }],
    ...extra,
  })

  it('PUT can add, change and remove source', async () => {
    const bucket = await seedBucket()
    await seedPost(bucket, { images: [] })
    const put = async (extra: Record<string, unknown>) => {
      const version = (await bucket.head('blog/posts/solar.json'))!.etag
      return call(await editRequest('solar', { meta: editMeta(version, extra) }))
    }

    // add (raw input with tracking parameters is normalised)
    expect((await put({ source: { type: 'linkedin', url: `${URL1}?trk=abc` } })).status).toBe(200)
    expect((await stored(bucket, 'solar')).source).toEqual({ type: 'linkedin', url: URL1 })

    // change
    const url2 = 'https://www.linkedin.com/feed/update/urn:li:activity:7174373769216001234'
    expect((await put({ source: { type: 'linkedin', url: url2 } })).status).toBe(200)
    expect((await stored(bucket, 'solar')).source).toEqual({ type: 'linkedin', url: url2 })

    // remove (the editor omits it)
    expect((await put({})).status).toBe(200)
    expect('source' in (await stored(bucket, 'solar'))).toBe(false)
  })

  it('GET returns the stored source, and drops one that no longer passes the check', async () => {
    const bucket = await seedBucket()
    await seedPost(bucket, { images: [] })
    const key = 'blog/posts/solar.json'
    const base = JSON.parse(await (await bucket.get(key))!.text()) as Record<string, unknown>

    await bucket.put(key, JSON.stringify({ ...base, source: { type: 'linkedin', url: URL1 } }))
    let res = await get('/api/posts/solar', await signToken())
    expect(((await res.json()) as Record<string, unknown>).source).toEqual({ type: 'linkedin', url: URL1 })

    await bucket.put(key, JSON.stringify({ ...base, source: { type: 'linkedin', url: 'javascript:alert(1)' } }))
    res = await get('/api/posts/solar', await signToken())
    expect('source' in ((await res.json()) as Record<string, unknown>)).toBe(false)
  })

  it('unknown keys inside source, or a type other than linkedin → 400, nothing changed', async () => {
    const bucket = await seedBucket()
    await seedPost(bucket, { images: [] })
    const before = await (await bucket.get('blog/posts/solar.json'))!.text()
    const version = (await bucket.head('blog/posts/solar.json'))!.etag
    for (const source of [
      { type: 'linkedin', url: URL1, extra: 1 },
      { type: 'facebook', url: URL1 },
      { type: 'linkedin', url: 'http://www.linkedin.com/posts/x' },
      null,
    ]) {
      const res = await call(await editRequest('solar', { meta: editMeta(version, { source }) }))
      expect(res.status).toBe(400)
    }
    expect(await (await bucket.get('blog/posts/solar.json'))!.text()).toBe(before)
  })

  it('adding a cover to a post created without one makes the list card use it', async () => {
    const bucket = await seedBucket()
    expect(
      (await call(await uploadRequest({ meta: withSource({ type: 'linkedin', url: URL1 }, textOnly), files: {} }))).status,
    ).toBe(201)
    const version = (await bucket.head(`blog/posts/${SLUG}.json`))!.etag
    const res = await call(
      await editRequest(SLUG, {
        meta: editMeta(version, { source: { type: 'linkedin', url: URL1 } }),
        files: { cover: { bytes: JPG() } },
      }),
    )
    expect(res.status).toBe(200)
    expect(await bucket.head(`blog/images/${SLUG}`)).not.toBeNull()
    const index = (await (await bucket.get('blog/index.json'))!.json()) as Record<string, unknown>[]
    expect(index.at(-1)).toMatchObject({ slug: SLUG, image: SLUG })
  })
})
