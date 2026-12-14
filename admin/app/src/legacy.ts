// Display-only conversion of legacy posts (an HTML `content` string, no `blocks`).
// The result is plain text that is saved as text blocks; HTML never reaches the live DOM
// and the server never writes `content`.

const MAX_TEXT = 20000

/** HTML -> text. `DOMParser` makes an inert document (no scripts run, nothing loads); only `textContent` is read. */
function htmlToText(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  doc.querySelectorAll('script, style').forEach((el) => el.remove()) // never show code as text
  return (doc.body.textContent ?? '').replace(/\r\n?/g, '\n').trim()
}

/** Runs of 2+ `<br>` split paragraphs; a single `<br>` becomes a newline. */
export function legacyToParagraphs(content: string): string[] {
  return content
    .split(/(?:<br\s*\/?>\s*){2,}/i)
    .map((part) => htmlToText(part.replace(/<br\s*\/?>/gi, '\n')))
    .filter((p) => p !== '')
}

/** Groups paragraphs into text blocks (blank line between paragraphs), each within the 20,000 character limit. */
export function legacyToTextBlocks(content: string): string[] {
  const blocks: string[] = []
  let cur = ''
  for (const p of legacyToParagraphs(content)) {
    const chunks = p.length > MAX_TEXT ? p.match(new RegExp(`[\\s\\S]{1,${MAX_TEXT}}`, 'g')) ?? [] : [p]
    for (const c of chunks) {
      if (cur && [...cur].length + 2 + [...c].length > MAX_TEXT) {
        blocks.push(cur)
        cur = c
      } else {
        cur = cur ? `${cur}\n\n${c}` : c
      }
    }
  }
  if (cur) blocks.push(cur)
  return blocks.length ? blocks : ['']
}
