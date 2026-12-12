import type { ParsedPost } from './validate'

export class PublishError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

interface IndexEntry {
  id: number
  title: string
  slug: string
  date: string
  excerpt: string
  image: string
}

const JSON_META = { contentType: 'application/json', cacheControl: 'public, max-age=60' }
const INDEX_KEY = 'blog/index.json'
const DUPLICATE = 'A post with this title already exists'

function randomHex(bytes: number): string {
  const a = crypto.getRandomValues(new Uint8Array(bytes))
  return [...a].map((b) => b.toString(16).padStart(2, '0')).join('')
}

async function readIndex(bucket: R2Bucket): Promise<{ entries: unknown[]; etag: string }> {
  const obj = await bucket.get(INDEX_KEY)
  if (!obj) throw new Error('index.json missing') // fail closed: never invent a new index
  const parsed: unknown = await obj.json()
  if (!Array.isArray(parsed)) throw new Error('index.json is not an array')
  return { entries: parsed, etag: obj.etag }
}

function hasSlug(entries: unknown[], slug: string): boolean {
  return entries.some((e) => typeof e === 'object' && e !== null && (e as { slug?: unknown }).slug === slug)
}

function nextId(entries: unknown[]): number {
  let max = 0
  for (const e of entries) {
    const id = typeof e === 'object' && e !== null ? Number((e as { id?: unknown }).id) : NaN
    if (Number.isFinite(id) && id > max) max = id
  }
  return max + 1
}

export async function publishPost(
  bucket: R2Bucket,
  post: ParsedPost,
  email: string,
  publicSiteUrl: string,
): Promise<{ slug: string; url: string }> {
  const { slug } = post
  const postKey = `blog/posts/${slug}.json`
  const coverKey = `blog/images/${slug}`

  // 1. Refuse to overwrite anything that already exists.
  if ((await bucket.head(postKey)) || (await bucket.head(coverKey))) throw new PublishError(409, DUPLICATE)
  if (hasSlug((await readIndex(bucket)).entries, slug)) throw new PublishError(409, DUPLICATE)

  const created: string[] = []
  // Create-only put: `etagDoesNotMatch: '*'` fails if the key already exists.
  const putNew = async (key: string, value: ArrayBuffer | Uint8Array | string, opts: R2PutOptions) => {
    const res = await bucket.put(key, value, { ...opts, onlyIf: { etagDoesNotMatch: '*' } })
    if (res === null) throw new PublishError(409, DUPLICATE)
    created.push(key) // only objects this request created are ever cleaned up
  }

  try {
    // 2. Body images, with Worker-generated names.
    const blocks: unknown[] = []
    let n = 0
    for (const b of post.blocks) {
      if (b.type === 'text') {
        blocks.push({ type: 'text', text: b.text })
        continue
      }
      const rel = `${slug}/${n}-${randomHex(4)}.${b.image.kind.ext}`
      n++
      await putNew(`blog/images/${rel}`, b.image.bytes, {
        httpMetadata: { contentType: b.image.kind.mime },
      })
      blocks.push(
        b.caption === undefined
          ? { type: 'image', src: rel, alt: b.alt }
          : { type: 'image', src: rel, alt: b.alt, caption: b.caption },
      )
    }

    // 3. Cover (no extension; the list card reads it from here).
    await putNew(coverKey, post.cover.bytes, { httpMetadata: { contentType: post.cover.kind.mime } })

    // 4. Post JSON. No `content` field, no email.
    await putNew(postKey, JSON.stringify({ title: post.title, slug, date: post.date, blocks }), {
      httpMetadata: JSON_META,
      customMetadata: { createdBy: email, createdAt: new Date().toISOString() },
    })

    // 5. Index last, with optimistic concurrency.
    let done = false
    for (let attempt = 0; attempt < 3 && !done; attempt++) {
      const { entries, etag } = await readIndex(bucket)
      if (hasSlug(entries, slug)) throw new PublishError(409, DUPLICATE)
      const entry: IndexEntry = {
        id: nextId(entries),
        title: post.title,
        slug,
        date: post.date,
        excerpt: post.excerpt,
        image: slug,
      }
      const res = await bucket.put(INDEX_KEY, JSON.stringify([...entries, entry]), {
        httpMetadata: JSON_META,
        onlyIf: { etagMatches: etag },
      })
      done = res !== null
    }
    if (!done) throw new PublishError(409, 'Another post was published at the same time. Please try again.')
  } catch (err) {
    // 6. Best-effort cleanup of everything this request created.
    await Promise.allSettled(created.map((k) => bucket.delete(k)))
    throw err
  }

  console.log(`published ${slug} by ${email}`)
  return { slug, url: `${publicSiteUrl.replace(/\/+$/, '')}/blog/${slug}` }
}
