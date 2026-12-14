import { sniffImage, type ImageKind } from './images'

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024
export const MAX_IMAGES = 20
const ALLOWED_FIELD_RE = /^(?:meta|cover|img(?:[0-9]|1[0-9]))$/
const IMG_FIELD_RE = /^img(?:[0-9]|1[0-9])$/

export interface ImageData {
  bytes: Uint8Array
  kind: ImageKind
}
export type ParsedBlock =
  | { type: 'text'; text: string }
  | { type: 'image'; alt: string; caption?: string; image: ImageData }

export interface ParsedPost {
  title: string
  date: string
  excerpt: string
  slug: string
  blocks: ParsedBlock[]
  cover: ImageData
}

export class ValidationError extends Error {}
const bad = (msg: string): never => {
  throw new ValidationError(msg)
}

/** CRLF/CR -> LF, strip control characters (except LF and tab) and bidi overrides, trim. */
export function normaliseText(s: string): string {
  return s
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000B-\u001F\u007F-\u009F‪-‮⁦-⁩]/g, '')
    .trim()
}

const len = (s: string) => [...s].length

function str(v: unknown, field: string): string {
  if (typeof v !== 'string') return bad(`${field} must be text`)
  return normaliseText(v)
}

function singleLine(v: unknown, field: string, max: number): string {
  const s = str(v, field)
  if (s.length === 0) bad(`${field} is required`)
  if (s.includes('\n')) bad(`${field} must be a single line`)
  if (len(s) > max) bad(`${field} must be at most ${max} characters`)
  return s
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function checkKeys(obj: Record<string, unknown>, allowed: string[], what: string) {
  for (const k of Object.keys(obj)) {
    if (!allowed.includes(k)) bad(`Unknown field "${k.slice(0, 40)}" in ${what}`)
  }
}

export function validDate(s: string): boolean {
  const m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(s)
  if (!m) return false
  const d = Number(m[1])
  const mo = Number(m[2])
  const y = Number(m[3])
  const dt = new Date(Date.UTC(y, mo - 1, d))
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d
}

/** Same derivation as scripts/blog-post.mjs. */
export function slugify(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

async function readImage(v: string | File | null, label: string): Promise<ImageData> {
  if (v === null) return bad(`${label} is missing`)
  if (typeof v === 'string') return bad(`${label} must be a file`)
  if (v.size < 1) return bad(`${label} is empty`)
  if (v.size > MAX_IMAGE_BYTES) return bad(`${label} is larger than 5 MB`)
  const bytes = new Uint8Array(await v.arrayBuffer())
  if (bytes.length < 1 || bytes.length > MAX_IMAGE_BYTES) return bad(`${label} must be between 1 byte and 5 MB`)
  // Type comes from magic bytes only: filename and browser MIME type are ignored.
  const kind = sniffImage(bytes)
  if (!kind) return bad(`${label} must be a JPEG, PNG or WebP image`)
  return { bytes, kind }
}

export async function parseUpload(form: FormData): Promise<ParsedPost> {
  // ---- form field names ----
  const seen = new Set<string>()
  for (const key of form.keys()) {
    if (!ALLOWED_FIELD_RE.test(key)) bad('Unexpected form field')
    if (seen.has(key)) bad(`Duplicate form field "${key}"`)
    seen.add(key)
  }

  // ---- meta ----
  const rawMeta = form.get('meta')
  if (typeof rawMeta !== 'string') return bad('meta is required')
  let meta: unknown
  try {
    meta = JSON.parse(rawMeta)
  } catch {
    return bad('meta is not valid JSON')
  }
  if (!isPlainObject(meta)) return bad('meta must be an object')
  checkKeys(meta, ['title', 'date', 'excerpt', 'blocks'], 'meta')

  const title = singleLine(meta.title, 'Title', 150)
  const excerpt = singleLine(meta.excerpt, 'Excerpt', 300)
  const date = str(meta.date, 'Date')
  if (!validDate(date)) bad('Date must be a real date in DD-MM-YYYY format')

  // ---- slug ----
  const slug = slugify(title)
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length < 3 || slug.length > 100) {
    bad('Title must produce a URL of 3 to 100 letters, numbers and dashes. Use more letters or numbers.')
  }

  // ---- blocks ----
  if (!Array.isArray(meta.blocks)) return bad('blocks must be a list')
  const rawBlocks: unknown[] = meta.blocks
  if (rawBlocks.length < 1 || rawBlocks.length > 40) bad('A post needs between 1 and 40 blocks')

  type Pending =
    | { type: 'text'; text: string }
    | { type: 'image'; file: string; alt: string; caption?: string }
  const pending: Pending[] = []
  const referenced = new Set<string>()
  for (const [i, b] of rawBlocks.entries()) {
    const n = i + 1
    if (!isPlainObject(b)) return bad(`Block ${n} is not valid`)
    if (b.type === 'text') {
      checkKeys(b, ['type', 'text'], `block ${n}`)
      const text = str(b.text, `Block ${n} text`)
      if (text.length === 0) bad(`Block ${n}: text can't be empty`)
      if (len(text) > 20000) bad(`Block ${n}: text must be at most 20,000 characters`)
      pending.push({ type: 'text', text })
    } else if (b.type === 'image') {
      checkKeys(b, ['type', 'file', 'alt', 'caption'], `block ${n}`)
      if (typeof b.file !== 'string' || !IMG_FIELD_RE.test(b.file)) bad(`Block ${n}: invalid image reference`)
      const file = b.file as string
      if (referenced.has(file)) bad(`Block ${n}: image ${file} is used more than once`)
      referenced.add(file)
      const alt = str(b.alt, `Block ${n} alt text`)
      if (alt.length === 0) bad(`Block ${n}: alt text is required`)
      if (len(alt) > 200) bad(`Block ${n}: alt text must be at most 200 characters`)
      let caption: string | undefined
      if (b.caption !== undefined) {
        caption = str(b.caption, `Block ${n} caption`)
        if (len(caption) > 200) bad(`Block ${n}: caption must be at most 200 characters`)
        if (caption === '') caption = undefined
      }
      pending.push(caption === undefined ? { type: 'image', file, alt } : { type: 'image', file, alt, caption })
    } else {
      bad(`Block ${n} has an unknown type`)
    }
  }
  if (pending[0]?.type !== 'text') bad('The first block must be text')
  if (pending[pending.length - 1]?.type !== 'text') bad('The last block must be text')
  for (let i = 1; i < pending.length; i++) {
    if (pending[i]?.type === 'image' && pending[i - 1]?.type === 'image') {
      bad('Two images can\'t be next to each other; put text between them')
    }
  }
  if (referenced.size > MAX_IMAGES) bad('At most 20 images are allowed')

  // ---- every imgN present must be referenced, every reference present ----
  for (const key of seen) {
    if (IMG_FIELD_RE.test(key) && !referenced.has(key)) bad(`Image ${key} is not used by any block`)
  }
  for (const file of referenced) {
    if (!seen.has(file)) bad(`Image ${file} is referenced but missing`)
  }

  // ---- images ----
  const cover = await readImage(form.get('cover'), 'Cover image')
  const blocks: ParsedBlock[] = []
  for (const [i, p] of pending.entries()) {
    if (p.type === 'text') {
      blocks.push(p)
    } else {
      const image = await readImage(form.get(p.file), `Image in block ${i + 1}`)
      blocks.push(
        p.caption === undefined
          ? { type: 'image', alt: p.alt, image }
          : { type: 'image', alt: p.alt, caption: p.caption, image },
      )
    }
  }

  return { title, date, excerpt, slug, blocks, cover }
}
