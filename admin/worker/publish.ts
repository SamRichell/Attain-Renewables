import { parseLinkedInUrl } from '../shared/linkedin'
import { ValidationError, type ParsedEdit, type ParsedPost } from './validate'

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

export async function readIndex(bucket: R2Bucket): Promise<{ entries: unknown[]; etag: string }> {
  const obj = await bucket.get(INDEX_KEY)
  if (!obj) throw new Error('index.json missing') // fail closed: never invent a new index
  const parsed: unknown = await obj.json()
  if (!Array.isArray(parsed)) throw new Error('index.json is not an array')
  return { entries: parsed, etag: obj.etag }
}

export function hasSlug(entries: unknown[], slug: string): boolean {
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

    // 3. Cover (no extension; the list card reads it from here). Absent only for posts with a `source`.
    if (post.cover) await putNew(coverKey, post.cover.bytes, { httpMetadata: { contentType: post.cover.kind.mime } })

    // 4. Post JSON. No `content` field, no email.
    const body: Record<string, unknown> = { title: post.title, slug, date: post.date, blocks }
    if (post.source) body.source = { type: post.source.type, url: post.source.url }
    await putNew(postKey, JSON.stringify(body), {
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
        image: post.cover ? slug : '',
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

// ====================================================================== edit & delete

const STALE = 'This post was changed by someone else. Reload to see the latest version.'
const NOT_FOUND = 'Post not found'
const IMAGES_PREFIX = 'blog/images/'

const postKeyOf = (slug: string) => `blog/posts/${slug}.json`

/** `trash/<slug>-<unix seconds>-<16 random hex>`: unguessable, because the bucket is publicly readable. */
function newTrashFolder(slug: string): string {
  return `trash/${slug}-${Math.floor(Date.now() / 1000)}-${randomHex(8)}`
}

/** Copies an already-fetched object into the trash (create-only) and checks the copy exists. */
async function copyToTrash(bucket: R2Bucket, key: string, obj: R2ObjectBody, folder: string, email: string) {
  if (!key.startsWith('blog/')) throw new Error('refusing to trash a key outside blog/')
  const dest = `${folder}/${key.slice('blog/'.length)}`
  const bytes = await obj.arrayBuffer()
  const put = await bucket.put(dest, bytes, {
    httpMetadata: obj.httpMetadata,
    customMetadata: { ...obj.customMetadata, deletedBy: email, deletedAt: new Date().toISOString() },
    onlyIf: { etagDoesNotMatch: '*' },
  })
  if (put === null) throw new Error('trash destination already exists')
  const check = await bucket.head(dest)
  if (!check || check.size !== bytes.byteLength) throw new Error('trash copy could not be verified')
}

/** R2 has no move: copy, verify, then delete the original. Returns false if the key was already gone. */
async function moveToTrash(bucket: R2Bucket, key: string, folder: string, email: string): Promise<boolean> {
  const obj = await bucket.get(key)
  if (!obj) return false
  await copyToTrash(bucket, key, obj, folder, email)
  await bucket.delete(key)
  return true
}

/** Applies `change` to the index entries with etag concurrency, retrying up to 3 times. */
async function updateIndex(
  bucket: R2Bucket,
  change: (entries: unknown[]) => unknown[] | null,
  conflictMessage: string,
): Promise<void> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const { entries, etag } = await readIndex(bucket)
    const next = change(entries)
    if (next === null) return // nothing to change
    const res = await bucket.put(INDEX_KEY, JSON.stringify(next), {
      httpMetadata: JSON_META,
      onlyIf: { etagMatches: etag },
    })
    if (res !== null) return
  }
  throw new PublishError(409, conflictMessage)
}

const slugOf = (e: unknown) => (typeof e === 'object' && e !== null ? (e as { slug?: unknown }).slug : undefined)

export interface PostSummary {
  slug: string
  title: string
  date: string
  excerpt: string
}

const text = (v: unknown) => (typeof v === 'string' ? v : '')

export async function listPosts(bucket: R2Bucket): Promise<PostSummary[]> {
  const { entries } = await readIndex(bucket)
  const out: PostSummary[] = []
  for (const e of entries) {
    if (typeof e !== 'object' || e === null || typeof slugOf(e) !== 'string') continue
    const o = e as Record<string, unknown>
    out.push({ slug: text(o.slug), title: text(o.title), date: text(o.date), excerpt: text(o.excerpt) })
  }
  return out
}

/** The stored post's image blocks, as the editor should see them. Unknown block shapes are dropped. */
function publicBlocks(raw: unknown): unknown[] | undefined {
  if (!Array.isArray(raw)) return undefined
  const out: unknown[] = []
  for (const b of raw) {
    if (typeof b !== 'object' || b === null) continue
    const o = b as Record<string, unknown>
    if (o.type === 'text' && typeof o.text === 'string') out.push({ type: 'text', text: o.text })
    else if (o.type === 'image' && typeof o.src === 'string') {
      const img: Record<string, string> = { type: 'image', src: o.src, alt: text(o.alt) }
      if (typeof o.caption === 'string' && o.caption !== '') img.caption = o.caption
      out.push(img)
    }
  }
  return out
}

export async function getPost(bucket: R2Bucket, slug: string): Promise<Record<string, unknown>> {
  const obj = await bucket.get(postKeyOf(slug))
  if (!obj) throw new PublishError(404, NOT_FOUND)
  const post: unknown = JSON.parse(await obj.text())
  if (typeof post !== 'object' || post === null || Array.isArray(post)) throw new Error('post JSON is not an object')
  const p = post as Record<string, unknown>
  const entry = (await readIndex(bucket)).entries.find((e) => slugOf(e) === slug)
  const excerpt = typeof entry === 'object' && entry !== null ? text((entry as Record<string, unknown>).excerpt) : ''
  const out: Record<string, unknown> = { title: text(p.title), slug, date: text(p.date), excerpt }
  const blocks = publicBlocks(p.blocks)
  if (blocks) out.blocks = blocks
  else if (typeof p.content === 'string') out.content = p.content
  // Only a source that still passes the URL check is handed to the editor (and so can be saved back).
  const src = typeof p.source === 'object' && p.source !== null ? (p.source as Record<string, unknown>) : null
  const srcUrl = src && src.type === 'linkedin' ? parseLinkedInUrl(src.url) : null
  if (srcUrl) out.source = { type: 'linkedin', url: srcUrl }
  out.version = obj.etag
  return out
}

export async function editPost(
  bucket: R2Bucket,
  slug: string,
  edit: ParsedEdit,
  email: string,
  publicSiteUrl: string,
): Promise<{ slug: string; url: string }> {
  const postKey = postKeyOf(slug)
  const coverKey = `${IMAGES_PREFIX}${slug}`

  // 1. Current post: must exist, and must still be the version the editor loaded.
  const current = await bucket.get(postKey)
  if (!current) throw new PublishError(404, NOT_FOUND)
  if (current.etag !== edit.version) throw new PublishError(409, STALE)
  const stored: unknown = JSON.parse(await current.text())
  const storedBlocks =
    typeof stored === 'object' && stored !== null && Array.isArray((stored as { blocks?: unknown }).blocks)
      ? ((stored as { blocks: unknown[] }).blocks)
      : []
  // The only `existing` values ever accepted are srcs of the stored post, compared as plain strings.
  const allowed = new Set<string>()
  for (const b of storedBlocks) {
    const src = typeof b === 'object' && b !== null ? (b as { src?: unknown }).src : undefined
    if (typeof src === 'string' && (b as { type?: unknown }).type === 'image' && src.startsWith(`${slug}/`)) allowed.add(src)
  }
  const kept = new Set<string>()
  for (const [i, b] of edit.blocks.entries()) {
    if (b.type === 'image' && 'existing' in b) {
      if (!allowed.has(b.existing)) throw new ValidationError(`Block ${i + 1}: that image is not part of this post`)
      kept.add(b.existing)
    }
  }

  const created: string[] = []
  const putNew = async (key: string, value: ArrayBuffer | Uint8Array | string, opts: R2PutOptions) => {
    const res = await bucket.put(key, value, { ...opts, onlyIf: { etagDoesNotMatch: '*' } })
    if (res === null) throw new PublishError(409, 'Could not save the image, please try again')
    created.push(key)
  }

  try {
    // 2. New images: Worker-generated names, create-only puts.
    const blocks: unknown[] = []
    let n = 0
    for (const b of edit.blocks) {
      if (b.type === 'text') {
        blocks.push({ type: 'text', text: b.text })
        continue
      }
      let src: string
      if ('existing' in b) {
        src = b.existing
      } else {
        src = `${slug}/${n++}-${randomHex(4)}.${b.image.kind.ext}`
        await putNew(`${IMAGES_PREFIX}${src}`, b.image.bytes, { httpMetadata: { contentType: b.image.kind.mime } })
      }
      blocks.push(b.caption === undefined ? { type: 'image', src, alt: b.alt } : { type: 'image', src, alt: b.alt, caption: b.caption })
    }

    // 4. Post JSON, only if nobody changed it since it was loaded. No `content`, no email.
    const meta: Record<string, string> = {}
    for (const k of ['createdBy', 'createdAt'] as const) {
      const v = current.customMetadata?.[k]
      if (typeof v === 'string') meta[k] = v
    }
    meta.updatedBy = email
    meta.updatedAt = new Date().toISOString()
    const body: Record<string, unknown> = { title: edit.title, slug, date: edit.date, blocks }
    if (edit.source) body.source = { type: edit.source.type, url: edit.source.url }
    const res = await bucket.put(postKey, JSON.stringify(body), {
      httpMetadata: JSON_META,
      customMetadata: meta,
      onlyIf: { etagMatches: current.etag },
    })
    if (res === null) throw new PublishError(409, STALE)
  } catch (err) {
    // 7. Only objects this request created are removed; existing ones are never touched.
    await Promise.allSettled(created.map((k) => bucket.delete(k)))
    throw err
  }

  // From here the post is already saved, so new images are never cleaned up.

  // 5. Index entry (keeps id and image); re-added if it had gone missing.
  await updateIndex(
    bucket,
    (entries) => {
      let found = false
      const next = entries.map((e) => {
        if (slugOf(e) !== slug) return e
        found = true
        // A newly added cover makes the list card use it (the entry has image '' for a post created without one).
        return { ...(e as object), title: edit.title, date: edit.date, excerpt: edit.excerpt, ...(edit.cover ? { image: slug } : {}) }
      })
      if (!found) next.push({ id: nextId(entries), title: edit.title, slug, date: edit.date, excerpt: edit.excerpt, image: slug })
      return next
    },
    'Your changes were saved, but the blog list could not be updated. Reload and save again.',
  )

  // 6. Images the post no longer uses go to the trash. Best effort: the post is already correct.
  const folder = newTrashFolder(slug)
  for (const src of allowed) {
    if (kept.has(src)) continue
    try {
      await moveToTrash(bucket, `${IMAGES_PREFIX}${src}`, folder, email)
    } catch (e) {
      console.error(`could not trash ${slug} image: ${e instanceof Error ? e.message : 'unknown'}`.slice(0, 300))
    }
  }

  // 3. Cover.
  // SPEC DEVIATION (allowed fallback in the spec): R2 can't rename or make "temp key then replace"
  // atomic, and rolling back an existing object would break "never touch existing ones". So the
  // cover is replaced AFTER the post JSON and index succeed, as a conditional write against the
  // cover etag we just archived. The old cover is copied to the trash first.
  if (edit.cover) {
    try {
      const old = await bucket.get(coverKey)
      if (old) {
        await copyToTrash(bucket, coverKey, old, folder, email)
        const res = await bucket.put(coverKey, edit.cover.bytes, {
          httpMetadata: { contentType: edit.cover.kind.mime },
          onlyIf: { etagMatches: old.etag },
        })
        if (res === null) throw new Error('cover changed concurrently')
      } else {
        const res = await bucket.put(coverKey, edit.cover.bytes, {
          httpMetadata: { contentType: edit.cover.kind.mime },
          onlyIf: { etagDoesNotMatch: '*' },
        })
        if (res === null) throw new Error('cover appeared concurrently')
      }
    } catch (e) {
      console.error(`cover replace failed for ${slug}: ${e instanceof Error ? e.message : 'unknown'}`.slice(0, 300))
      throw new PublishError(500, 'Your changes were saved, but the cover picture could not be replaced. Reload and try the cover again.')
    }
  }

  console.log(`edited ${slug} by ${email}`)
  return { slug, url: `${publicSiteUrl.replace(/\/+$/, '')}/blog/${slug}` }
}

export async function deletePost(bucket: R2Bucket, slug: string, email: string): Promise<{ slug: string }> {
  const postKey = postKeyOf(slug)
  // 1. Must exist.
  if (!(await bucket.head(postKey))) throw new PublishError(404, NOT_FOUND)

  // 2. Hide it from the public list first.
  await updateIndex(
    bucket,
    (entries) => (entries.some((e) => slugOf(e) === slug) ? entries.filter((e) => slugOf(e) !== slug) : null),
    'The blog list was changed at the same time. Please try again.',
  )

  // 3. Everything that belongs to the post. The prefix ends with "/" so `solar` can never match `solar-panels`.
  const prefix = `${IMAGES_PREFIX}${slug}/`
  const keys: string[] = [postKey, `${IMAGES_PREFIX}${slug}`]
  let cursor: string | undefined
  do {
    const page = await bucket.list({ prefix, cursor })
    for (const o of page.objects) if (o.key.startsWith(prefix)) keys.push(o.key)
    cursor = page.truncated ? page.cursor : undefined
  } while (cursor)

  // 4. Move each one; on any failure stop without deleting that original.
  const folder = newTrashFolder(slug)
  for (const [i, key] of keys.entries()) {
    try {
      await moveToTrash(bucket, key, folder, email)
    } catch (e) {
      console.error(
        `delete of ${slug} stopped (${e instanceof Error ? e.message : 'unknown'}); not moved: ${keys.slice(i).join(', ')}`.slice(0, 1000),
      )
      throw new PublishError(500, 'The post is hidden from the website, but some of its files could not be moved to the trash. Ask a developer to check.')
    }
  }

  console.log(`deleted ${slug} by ${email} to ${folder}`)
  return { slug }
}
