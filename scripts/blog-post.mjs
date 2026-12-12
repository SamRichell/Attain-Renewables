#!/usr/bin/env node
// Turns a simple text file into a blog post JSON (blog-out/<slug>.json).
// Usage: npm run blog:post -- path/to/post.txt
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

const fail = (msg) => {
  console.error(`Error: ${msg}`)
  process.exit(1)
}

const file = process.argv[2]
if (!file) fail('no input file given. Usage: npm run blog:post -- path/to/post.txt')

let raw
try {
  raw = readFileSync(resolve(file), 'utf8')
} catch {
  fail(`could not read "${file}"`)
}

const lines = raw.replace(/^﻿/, '').split(/\r?\n/)
const sepIndex = lines.findIndex((l) => l.trim() === '---')
if (sepIndex === -1) fail('missing "---" line separating the header from the body')

// ---- header ----
const header = {}
for (let i = 0; i < sepIndex; i++) {
  const line = lines[i]
  if (!line.trim()) continue
  const m = line.match(/^([A-Za-z]+)\s*:\s*(.*)$/)
  if (!m) fail(`line ${i + 1}: header lines must look like "key: value" (got "${line}")`)
  header[m[1].toLowerCase()] = m[2].trim()
}

for (const key of ['title', 'date', 'excerpt']) {
  if (!header[key]) fail(`missing required header "${key}:"`)
}
if (!/^\d{2}-\d{2}-\d{4}$/.test(header.date)) {
  fail(`date "${header.date}" must be in DD-MM-YYYY format, e.g. 04-05-2026`)
}

const slug = (header.slug || header.title)
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, '-')
  .replace(/^-+|-+$/g, '')
if (!slug) fail('could not work out a slug from the title; add a "slug:" header')

// ---- body ----
// Split into paragraphs on blank lines, remembering the first line number of each.
const paragraphs = []
let current = null
for (let i = sepIndex + 1; i < lines.length; i++) {
  if (!lines[i].trim()) {
    current = null
    continue
  }
  if (!current) {
    current = { startLine: i + 1, lines: [] }
    paragraphs.push(current)
  }
  current.lines.push({ n: i + 1, text: lines[i].trim() })
}

const IMAGE_RE = /^!\[([^\]]*)\]\(\s*([^\s)]+)(?:\s+"([^"]*)")?\s*\)$/
const blocks = []
const imageSrcs = []
let textBuffer = []
const flushText = () => {
  if (textBuffer.length) blocks.push({ type: 'text', text: textBuffer.join('\n\n') })
  textBuffer = []
}

for (const p of paragraphs) {
  const joined = p.lines.map((l) => l.text).join('\n')
  const single = p.lines.length === 1 ? p.lines[0].text.match(IMAGE_RE) : null
  if (single) {
    flushText()
    const block = { type: 'image', src: single[2], alt: single[1] }
    if (single[3]) block.caption = single[3]
    blocks.push(block)
    imageSrcs.push(single[2])
  } else {
    const bad = p.lines.find((l) => l.text.includes('!['))
    if (bad) {
      fail(
        `line ${bad.n}: an image must be on its own, with a blank line before and after it (found image mixed into text)`
      )
    }
    textBuffer.push(joined)
  }
}
flushText()

if (!blocks.length) fail('the body is empty: add some text after the "---" line')

// ---- output ----
const post = { title: header.title, slug, date: header.date, blocks }
mkdirSync('blog-out', { recursive: true })
const outPath = `blog-out/${slug}.json`
writeFileSync(outPath, JSON.stringify(post, null, 2) + '\n', 'utf8')

const indexEntry = {
  id: '<next id>',
  title: header.title,
  slug,
  date: header.date,
  excerpt: header.excerpt,
}
if (header.cover) indexEntry.image = header.cover

const isLocal = (s) => !/^(https?:\/\/|\/)/.test(s)
const images = [...new Set(imageSrcs.filter((s) => s && isLocal(s)))]

console.log(`Wrote ${outPath}\n`)
console.log('1) Add this entry to blog/index.json (replace "<next id>" with the next number):\n')
console.log(JSON.stringify(indexEntry, null, 2))
console.log('\n2) Upload commands (replace <BUCKET> with your R2 bucket name):\n')
console.log(
  `npx wrangler r2 object put <BUCKET>/blog/posts/${slug}.json --file ${outPath} --content-type application/json --remote`
)
// The blog list card (and old-format posts) read the cover from blog/images/<slug>, with no extension.
if (header.cover) {
  const file = header.cover.split('/').pop()
  const ext = file.split('.').pop().toLowerCase()
  const type = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' }[ext] ?? 'image/jpeg'
  console.log(
    `npx wrangler r2 object put <BUCKET>/blog/images/${slug} --file <path-to-your-image>/${file} --content-type ${type} --remote   # cover image for the blog list`
  )
}
for (const img of images) {
  console.log(`npx wrangler r2 object put <BUCKET>/blog/images/${img} --file <path-to-your-image>/${img.split('/').pop()} --remote`)
}
console.log('\nThen upload the updated index.json the same way (blog/index.json).')
