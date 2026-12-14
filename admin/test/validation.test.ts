import { beforeEach, describe, expect, it } from 'vitest'
import { call, GIF, goodFiles, goodMeta, JPG, PNG, seedBucket, SVG, uploadRequest, type UploadOptions } from './helpers'

async function post(o: UploadOptions) {
  return call(await uploadRequest(o))
}
async function expect400(o: UploadOptions, includes?: string) {
  const res = await post(o)
  expect(res.status).toBe(400)
  const body = (await res.json()) as { error: string }
  if (includes) expect(body.error.toLowerCase()).toContain(includes.toLowerCase())
}
const withBlocks = (blocks: unknown[]) => ({ ...goodMeta(), blocks })

beforeEach(async () => {
  await seedBucket()
})

describe('validation', () => {
  it('unknown form field → 400', async () => {
    await expect400({ extraFields: { evil: 'x' } })
  })
  it('imgN beyond img19 → 400', async () => {
    await expect400({ files: { ...goodFiles(), img20: { bytes: PNG() } } })
  })
  it('unknown meta key → 400', async () => {
    await expect400({ meta: { ...goodMeta(), content: '<script>' } })
  })
  it('unknown block type → 400', async () => {
    await expect400({ meta: withBlocks([{ type: 'text', text: 'a' }, { type: 'html', html: '<b>' }, { type: 'text', text: 'b' }]) })
  })
  it('unknown block key → 400', async () => {
    await expect400({ meta: withBlocks([{ type: 'text', text: 'a', html: '<b>' }]) })
  })
  it('two images next to each other → 400', async () => {
    await expect400({
      meta: withBlocks([
        { type: 'text', text: 'a' },
        { type: 'image', file: 'img0', alt: 'x' },
        { type: 'image', file: 'img1', alt: 'y' },
        { type: 'text', text: 'b' },
      ]),
      files: { ...goodFiles(), img1: { bytes: PNG() } },
    }, 'next to each other')
  })
  it('first block is an image → 400', async () => {
    await expect400({
      meta: withBlocks([{ type: 'image', file: 'img0', alt: 'x' }, { type: 'text', text: 'a' }]),
    }, 'first block')
  })
  it('last block is an image → 400', async () => {
    await expect400({
      meta: withBlocks([{ type: 'text', text: 'a' }, { type: 'image', file: 'img0', alt: 'x' }]),
    }, 'last block')
  })
  it('image block references a missing file → 400', async () => {
    const { cover } = goodFiles()
    await expect400({ files: { cover } }, 'missing')
  })
  it('unreferenced imgN → 400', async () => {
    await expect400({ files: { ...goodFiles(), img1: { bytes: PNG() } } }, 'not used')
  })
  it('same image referenced twice → 400', async () => {
    await expect400({
      meta: withBlocks([
        { type: 'text', text: 'a' },
        { type: 'image', file: 'img0', alt: 'x' },
        { type: 'text', text: 'b' },
        { type: 'image', file: 'img0', alt: 'x' },
        { type: 'text', text: 'c' },
      ]),
    })
  })
  it('SVG named .png with type image/png → 400', async () => {
    await expect400({ files: { ...goodFiles(), img0: { bytes: SVG(), type: 'image/png', name: 'a.png' } } })
  })
  it('SVG as cover → 400', async () => {
    await expect400({ files: { ...goodFiles(), cover: { bytes: SVG(), type: 'image/jpeg', name: 'c.jpg' } } })
  })
  it('GIF → 400', async () => {
    await expect400({ files: { ...goodFiles(), img0: { bytes: GIF(), type: 'image/gif', name: 'a.gif' } } })
  })
  it('file over 5 MB → 400', async () => {
    const big = PNG(5 * 1024 * 1024)
    await expect400({ files: { ...goodFiles(), img0: { bytes: big } } }, '5 MB')
  })
  it('empty file → 400', async () => {
    await expect400({ files: { ...goodFiles(), img0: { bytes: new Uint8Array() } } })
  })
  it('missing cover → 400', async () => {
    await expect400({ files: { img0: goodFiles().img0 } }, 'cover')
  })
  it('bad date 31-02-2026 → 400', async () => {
    await expect400({ meta: { ...goodMeta(), date: '31-02-2026' } }, 'date')
  })
  it('wrong date format → 400', async () => {
    await expect400({ meta: { ...goodMeta(), date: '2026-05-04' } }, 'date')
  })
  it('multi-line title → 400', async () => {
    await expect400({ meta: { ...goodMeta(), title: 'Line one\nLine two' } }, 'single line')
  })
  it('title over 150 chars → 400', async () => {
    await expect400({ meta: { ...goodMeta(), title: 'a'.repeat(151) } })
  })
  it('alt text required → 400', async () => {
    await expect400({
      meta: withBlocks([{ type: 'text', text: 'a' }, { type: 'image', file: 'img0', alt: '  ' }, { type: 'text', text: 'b' }]),
    }, 'alt')
  })
  it('more than 40 blocks → 400', async () => {
    await expect400({ meta: withBlocks(Array.from({ length: 41 }, () => ({ type: 'text', text: 'a' }))), files: { cover: goodFiles().cover } })
  })
  it('text block over 20,000 chars → 400', async () => {
    await expect400({ meta: withBlocks([{ type: 'text', text: 'a'.repeat(20001) }]), files: { cover: goodFiles().cover } })
  })
  it('meta that is not JSON → 400', async () => {
    await expect400({ rawMeta: '{nope' })
  })
  it('a title made only of symbols → 400', async () => {
    await expect400({ meta: { ...goodMeta(), title: '!!! ???' } })
  })
  it('a title of ../../etc produces slug "etc" and writes nothing outside blog/', async () => {
    const bucket = await seedBucket()
    const res = await post({ meta: { ...goodMeta(), title: '../../etc' } })
    expect(res.status).toBe(201)
    expect(((await res.json()) as { slug: string }).slug).toBe('etc')
    const keys = (await bucket.list()).objects.map((o) => o.key)
    expect(keys.length).toBeGreaterThan(1)
    for (const k of keys) {
      expect(k.startsWith('blog/')).toBe(true)
      expect(k).not.toContain('..')
    }
    expect(keys).toContain('blog/posts/etc.json')
  })
  it('accepts JPEG, PNG and WebP by magic bytes regardless of filename', async () => {
    const res = await post({ files: { cover: { bytes: JPG(), name: 'cover.txt', type: 'text/plain' }, img0: { bytes: PNG(), name: 'x.exe' } } })
    expect(res.status).toBe(201)
  })
  it('strips control characters and normalises newlines', async () => {
    const bucket = await seedBucket()
    const res = await post({
      meta: { ...goodMeta(), blocks: [{ type: 'text', text: 'a\r\nb\u0000c\u0007d' }, { type: 'image', file: 'img0', alt: 'x' }, { type: 'text', text: 'z' }] },
    })
    expect(res.status).toBe(201)
    const saved = (await (await bucket.get('blog/posts/solar-panels-explained.json'))!.json()) as { blocks: { text?: string }[] }
    expect(saved.blocks[0]!.text).toBe('a\nbcd')
  })
})
