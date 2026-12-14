import { describe, expect, it } from 'vitest'
import { parseLinkedInUrl } from '../shared/linkedin'
import { buildBlocks, parseImportText } from '../app/src/importText'
import { dateFromLinkedInUrl } from '../app/src/linkedin'

const ID = '7174373769216001234' // 15 March 2024, 12:00 UTC (see the date tests)
const POST = 'https://www.linkedin.com/posts/jane-doe_solar-activity-7174373769216001234-AbCd'

describe('LinkedIn URL check: accepted', () => {
  it.each([
    ['a /posts/ link', POST, POST],
    ['an activity URN', `https://www.linkedin.com/feed/update/urn:li:activity:${ID}`, `https://www.linkedin.com/feed/update/urn:li:activity:${ID}`],
    ['a share URN', 'https://www.linkedin.com/feed/update/urn:li:share:7000000000000000000', 'https://www.linkedin.com/feed/update/urn:li:share:7000000000000000000'],
    ['a ugcPost URN', 'https://www.linkedin.com/feed/update/urn:li:ugcPost:7000000000000000000', 'https://www.linkedin.com/feed/update/urn:li:ugcPost:7000000000000000000'],
    ['%3A-encoded URN colons', `https://www.linkedin.com/feed/update/urn%3Ali%3Aactivity%3A${ID}`, `https://www.linkedin.com/feed/update/urn:li:activity:${ID}`],
    ['lower-case %3a', `https://www.linkedin.com/feed/update/urn%3ali%3aactivity%3a${ID}`, `https://www.linkedin.com/feed/update/urn:li:activity:${ID}`],
    ['a trailing slash (posts)', `${POST}/`, POST],
    ['a trailing slash (feed)', `https://www.linkedin.com/feed/update/urn:li:activity:${ID}/`, `https://www.linkedin.com/feed/update/urn:li:activity:${ID}`],
    ['linkedin.com without www', 'https://linkedin.com/posts/jane_x-activity-1', 'https://www.linkedin.com/posts/jane_x-activity-1'],
    ['an upper-case host', 'https://WWW.LinkedIn.com/posts/abc', 'https://www.linkedin.com/posts/abc'],
    ['surrounding spaces', `  ${POST}  `, POST],
  ])('%s', (_n, input, expected) => {
    expect(parseLinkedInUrl(input)).toBe(expected)
  })
})

describe('LinkedIn URL check: rejected', () => {
  const longPath = 'a'.repeat(480)
  it.each([
    ['http:', 'http://www.linkedin.com/posts/x'],
    ['no scheme', 'www.linkedin.com/posts/x'],
    ['a path-embedded host', 'https://evil.com/www.linkedin.com/posts/x'],
    ['a look-alike host suffix', 'https://www.linkedin.com.evil.com/posts/x'],
    ['a look-alike host prefix', 'https://evilwww.linkedin.com/posts/x'],
    ['userinfo', 'https://user@www.linkedin.com/posts/x'],
    ['userinfo that looks like the host', 'https://www.linkedin.com@evil.com/posts/x'],
    ['a port', 'https://www.linkedin.com:8443/posts/x'],
    ['the default port', 'https://www.linkedin.com:443/posts/x'],
    ['lnkd.in short links', 'https://lnkd.in/abc123'],
    ['another subdomain', 'https://uk.linkedin.com/posts/x'],
    ['a profile', 'https://www.linkedin.com/in/someone'],
    ['a company page', 'https://www.linkedin.com/company/acme'],
    ['javascript:', 'javascript:alert(1)'],
    ['javascript: with the host in it', 'javascript://www.linkedin.com/posts/x%0Aalert(1)'],
    ['data:', 'data:text/html,<script>alert(1)</script>'],
    ['over 500 characters', `https://www.linkedin.com/posts/${longPath}${'b'.repeat(40)}`],
    ['a newline', 'https://www.linkedin.com/posts/x\ny'],
    ['a tab that URL parsing would strip', 'https://www.linkedin.com/po\tsts/x'],
    ['a newline before the host', 'https://www.link\nedin.com/posts/x'],
    ['a space inside', 'https://www.linkedin.com/posts/a b'],
    ['a backslash', 'https://www.linkedin.com\\@evil.com/posts/x'],
    ['an empty path segment', 'https://www.linkedin.com/posts//x'],
    ['an empty slug', 'https://www.linkedin.com/posts/'],
    ['a nested segment', 'https://www.linkedin.com/posts/a/b'],
    ['a dot-dot that escapes /posts/', 'https://www.linkedin.com/posts/../in/someone'],
    ['an encoded dot-dot', 'https://www.linkedin.com/posts/%2e%2e/in/x'],
    ['a short URN id', 'https://www.linkedin.com/feed/update/urn:li:activity:123'],
    ['an unknown URN type', 'https://www.linkedin.com/feed/update/urn:li:person:1234567890123'],
    ['trailing junk after the URN', `https://www.linkedin.com/feed/update/urn:li:activity:${ID}/extra`],
    ['a double trailing slash', `${POST}//`],
    ['an empty string', ''],
    ['only spaces', '   '],
  ])('%s', (_n, input) => {
    expect(parseLinkedInUrl(input)).toBeNull()
  })

  it('non-string input', () => {
    for (const v of [undefined, null, 5, {}, ['https://www.linkedin.com/posts/x']]) expect(parseLinkedInUrl(v)).toBeNull()
  })

  it('exactly 500 characters is allowed, 501 is not', () => {
    const base = 'https://www.linkedin.com/posts/'
    // The path itself is limited to 300 characters, so pad with a query string to reach the length limit.
    const ok = `${base}x?${'q'.repeat(500 - base.length - 2)}`
    expect(ok).toHaveLength(500)
    expect(parseLinkedInUrl(ok)).toBe(`${base}x`)
    expect(parseLinkedInUrl(`${ok}q`)).toBeNull()
  })
})

describe('LinkedIn URL normalisation', () => {
  it('drops the query string and fragment', () => {
    expect(parseLinkedInUrl(`${POST}?utm_source=share&utm_medium=member_desktop&trk=abc#frag`)).toBe(POST)
    expect(parseLinkedInUrl(`https://linkedin.com/feed/update/urn:li:share:7000000000000000000/?trk=x#y`)).toBe(
      'https://www.linkedin.com/feed/update/urn:li:share:7000000000000000000',
    )
  })
})

describe('date from the link', () => {
  const now = new Date('2026-12-14T10:00:00Z')

  it('a known activity ID decodes to its known date', () => {
    expect(dateFromLinkedInUrl(POST, now)).toBe('2024-03-15')
    expect(dateFromLinkedInUrl(`https://www.linkedin.com/feed/update/urn:li:activity:${ID}`, now)).toBe('2024-03-15')
    expect(dateFromLinkedInUrl(`https://www.linkedin.com/feed/update/urn%3Ali%3Aactivity%3A${ID}`, now)).toBe('2024-03-15')
    expect(dateFromLinkedInUrl(`https://www.linkedin.com/feed/update/urn:li:share:${ID}`, now)).toBe('2024-03-15')
    expect(dateFromLinkedInUrl(`https://www.linkedin.com/feed/update/urn:li:ugcPost:${ID}`, now)).toBe('2024-03-15')
  })

  const today = '2026-12-14'
  it('a garbage ID falls back to today', () => {
    expect(dateFromLinkedInUrl('https://www.linkedin.com/posts/x-activity-notanumber-AbCd', now)).toBe(today)
    expect(dateFromLinkedInUrl('', now)).toBe(today)
    expect(dateFromLinkedInUrl('https://www.linkedin.com/posts/x-activity-123', now)).toBe(today)
    expect(dateFromLinkedInUrl('https://www.linkedin.com/posts/x-activity-99999999999999999999', now)).toBe(today)
  })

  it('an ID decoding to before 2010 or after tomorrow falls back to today', () => {
    const idFor = (ms: number) => String(BigInt(ms) << 22n).padStart(19, '0')
    expect(dateFromLinkedInUrl(`https://www.linkedin.com/posts/x-activity-${idFor(Date.UTC(2005, 0, 1))}-a`, now)).toBe(today)
    expect(dateFromLinkedInUrl(`https://www.linkedin.com/posts/x-activity-${idFor(Date.UTC(2031, 0, 1))}-a`, now)).toBe(today)
  })
})

describe('pasted text pre-fill', () => {
  const sample = `🚀 We just switched on 2 MW of solar #solar #cleanenergy

Our new rooftop array is live.

Here is what we learned:
- panels
- inverters

Thanks to the whole team!

#solar #renewables #energy …see more`

  it('title: strips leading emoji and hashtags; trailing hashtag lines and "see more" are removed', () => {
    const p = parseImportText(sample, true)
    expect(p.title).toBe('We just switched on 2 MW of solar #solar #cleanenergy')
    expect(p.paragraphs).toEqual(['Our new rooftop array is live.', 'Here is what we learned:\n- panels\n- inverters', 'Thanks to the whole team!'])
    expect(p.excerpt).toBe('Our new rooftop array is live. Here is what we learned: - panels - inverters Thanks to the whole team!')
  })

  it('keeps trailing hashtags when the box is unchecked', () => {
    const p = parseImportText(sample, false)
    expect(p.paragraphs.at(-1)).toBe('#solar #renewables #energy')
  })

  it('strips a hashtag-only or emoji-only prefix from the title', () => {
    expect(parseImportText('#hiring 🎉 Join us\n\nBody', true).title).toBe('Join us')
  })

  it('cuts a long title at a word boundary and keeps the whole line in the body', () => {
    const line = `${'word '.repeat(60)}end`
    const p = parseImportText(`${line}\n\nSecond.`, true)
    expect(p.title.length).toBeLessThanOrEqual(150)
    expect(p.title.endsWith('word')).toBe(true)
    expect(p.paragraphs[0]).toBe(line)
  })

  it('excerpt is at most 200 characters, cut at a word with an ellipsis, on one line', () => {
    const p = parseImportText(`Title\n\n${'lorem ipsum '.repeat(40)}`, true)
    expect([...p.excerpt].length).toBeLessThanOrEqual(201)
    expect(p.excerpt.endsWith('…')).toBe(true)
    expect(p.excerpt).not.toContain('\n')
  })

  it('removes "...more" and "… see more" artefacts at the end only', () => {
    expect(parseImportText('T\n\nBody text ...more', true).paragraphs).toEqual(['Body text'])
    expect(parseImportText('T\n\nBody … see more', true).paragraphs).toEqual(['Body'])
    expect(parseImportText('T\n\nI want more of this', true).paragraphs).toEqual(['I want more of this'])
  })

  it('a one-line post uses that line as the body too', () => {
    const p = parseImportText('Just one line', true)
    expect(p.title).toBe('Just one line')
    expect(p.paragraphs).toEqual(['Just one line'])
  })

  it('empty input gives nothing', () => {
    expect(parseImportText('  \n ', true)).toEqual({ title: '', excerpt: '', paragraphs: [] })
  })
})

describe('blocks with a picture', () => {
  it('first paragraph, picture, then the rest; starts and ends with text', () => {
    expect(buildBlocks(['one', 'two', 'three'], true)).toEqual([
      { type: 'text', text: 'one' },
      { type: 'image' },
      { type: 'text', text: 'two\n\nthree' },
    ])
  })
  it('a single paragraph gets no inline picture', () => {
    expect(buildBlocks(['only'], true)).toEqual([{ type: 'text', text: 'only' }])
  })
  it('without a picture everything is one text block', () => {
    expect(buildBlocks(['one', 'two'], false)).toEqual([{ type: 'text', text: 'one\n\ntwo' }])
  })
  it('very long text is split into blocks under the server limit', () => {
    const big = 'x'.repeat(15000)
    const blocks = buildBlocks([big, big, big], false)
    expect(blocks.length).toBe(3)
    for (const b of blocks) if (b.type === 'text') expect([...b.text].length).toBeLessThanOrEqual(20000)
  })
})
