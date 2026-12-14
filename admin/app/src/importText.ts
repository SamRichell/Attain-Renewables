// Turns pasted LinkedIn post text into a title, excerpt and blocks. Pure functions, no DOM.

const MAX_TITLE = 150
const MAX_EXCERPT = 200
const MAX_CHUNK = 19000 // under the server's 20,000-character block limit

const HASHTAG = '#[\\p{L}\\p{N}_]+'
const HASHTAG_LINE_RE = new RegExp(`^\\s*(?:${HASHTAG}\\s*)+$`, 'u')
const EMOJI = '\\p{Extended_Pictographic}\\uFE0F\\u200D\\u20E3\\u{1F3FB}-\\u{1F3FF}\\u{1F1E6}-\\u{1F1FF}'
const LEADING_NOISE_RE = new RegExp(`^(?:[\\s${EMOJI}]|${HASHTAG})+`, 'u')
const SEE_MORE_RE = /\s*(?:…|\.{3})\s*(?:see\s+)?more\s*$/i

const chars = (s: string) => [...s]

/** Cuts to at most `max` characters, backing up to a word boundary when it lands inside a word. */
function cutAtWord(s: string, max: number): string {
  const c = chars(s)
  if (c.length <= max) return s
  let cut = c.slice(0, max)
  if (!/\s/.test(c[max] as string)) {
    let last = cut.length - 1
    while (last > 0 && !/\s/.test(cut[last] as string)) last--
    if (last > 0) cut = cut.slice(0, last)
  }
  return cut.join('').trimEnd()
}

export interface ParsedImport {
  title: string
  excerpt: string
  /** Body paragraphs (blank-line separated; single newlines inside a paragraph are kept). Never empty for non-empty input. */
  paragraphs: string[]
}

export function parseImportText(raw: string, removeTrailingHashtags: boolean): ParsedImport {
  let text = raw.replace(/\r\n?/g, '\n').trim()
  text = text.replace(SEE_MORE_RE, '').trimEnd()

  let lines = text.split('\n')
  if (removeTrailingHashtags) {
    while (lines.length > 0) {
      const last = lines[lines.length - 1] as string
      if (last.trim() === '' || HASHTAG_LINE_RE.test(last)) lines.pop()
      else break
    }
  }
  const first = lines.findIndex((l) => l.trim() !== '')
  if (first < 0) return { title: '', excerpt: '', paragraphs: [] }

  const titleLine = (lines[first] as string).trim()
  const stripped = titleLine.replace(LEADING_NOISE_RE, '').trim()
  const title = cutAtWord(stripped, MAX_TITLE)
  lines = lines.slice(first + 1)

  let paragraphs = lines
    .join('\n')
    .split(/\n[ \t]*\n/)
    .map((p) => p.trim())
    .filter((p) => p !== '')

  // SPEC DEVIATION (small): when the first line was cut to fit the title, or there is nothing after it, the
  // whole line stays in the body so no text is lost (the spec says only "after removing the title line").
  if (chars(stripped).length > MAX_TITLE || paragraphs.length === 0) paragraphs = [titleLine, ...paragraphs]

  const flat = paragraphs.join(' ').replace(/\s+/g, ' ').trim()
  const excerpt = chars(flat).length > MAX_EXCERPT ? `${cutAtWord(flat, MAX_EXCERPT)}…` : flat
  return { title, excerpt, paragraphs }
}

export type DraftBlock = { type: 'text'; text: string } | { type: 'image' }

/** Packs paragraphs into text blocks under the server's per-block limit. */
function textBlocks(paragraphs: string[]): DraftBlock[] {
  const out: DraftBlock[] = []
  let cur = ''
  for (const p of paragraphs) {
    if (cur !== '' && chars(cur).length + 2 + chars(p).length > MAX_CHUNK) {
      out.push({ type: 'text', text: cur })
      cur = ''
    }
    cur = cur === '' ? p : `${cur}\n\n${p}`
  }
  if (cur !== '') out.push({ type: 'text', text: cur })
  return out
}

/**
 * Blocks for the post. With a picture: first paragraph, the picture, then the rest. A single paragraph
 * gets no inline picture (it is the cover only), so blocks always start and end with text.
 */
export function buildBlocks(paragraphs: string[], withPicture: boolean): DraftBlock[] {
  if (paragraphs.length === 0) return []
  if (!withPicture || paragraphs.length < 2) return textBlocks(paragraphs)
  return [...textBlocks([paragraphs[0] as string]), { type: 'image' }, ...textBlocks(paragraphs.slice(1))]
}
