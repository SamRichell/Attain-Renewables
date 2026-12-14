<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'

const MAX_BLOCKS = 40
const MAX_IMAGES = 20
const MAX_IMAGE_BYTES = 5 * 1024 * 1024
const ACCEPT = 'image/jpeg,image/png,image/webp'
const ACCEPTED_TYPES = ACCEPT.split(',')

type TextBlock = { id: number; type: 'text'; text: string }
type ImageBlock = {
  id: number
  type: 'image'
  file: File | null
  previewUrl: string
  alt: string
  caption: string
}
type Block = TextBlock | ImageBlock

let nextId = 1
const newText = (): TextBlock => ({ id: nextId++, type: 'text', text: '' })
const newImage = (): ImageBlock => ({ id: nextId++, type: 'image', file: null, previewUrl: '', alt: '', caption: '' })

function today(): string {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

const reload = () => window.location.reload()

// ---- who am I ----
const me = ref<{ state: 'loading' | 'ok' | 'expired' | 'forbidden' | 'error'; email: string }>({
  state: 'loading',
  email: '',
})

onMounted(async () => {
  try {
    const res = await fetch('/api/me', { credentials: 'same-origin', headers: { Accept: 'application/json' } })
    if (res.status === 401) me.value = { state: 'expired', email: '' }
    else if (res.status === 403) me.value = { state: 'forbidden', email: '' }
    else if (res.ok) {
      const data: unknown = await res.json()
      const email = typeof data === 'object' && data !== null ? (data as { email?: unknown }).email : undefined
      me.value = typeof email === 'string' ? { state: 'ok', email } : { state: 'error', email: '' }
    } else me.value = { state: 'error', email: '' }
  } catch {
    // A lapsed Access session redirects cross-origin, which surfaces here.
    me.value = { state: 'expired', email: '' }
  }
})

// ---- form state ----
const title = ref('')
const date = ref(today())
const excerpt = ref('')
const cover = reactive<{ file: File | null; previewUrl: string }>({ file: null, previewUrl: '' })
const blocks = ref<Block[]>([newText()])
const errors = ref<string[]>([])
const sending = ref(false)
const serverError = ref('')
const published = ref<{ url: string } | null>(null)
const formKey = ref(0)

function revoke(url: string) {
  if (url) URL.revokeObjectURL(url)
}
onBeforeUnmount(() => {
  revoke(cover.previewUrl)
  for (const b of blocks.value) if (b.type === 'image') revoke(b.previewUrl)
})

function onCover(e: Event) {
  const f = (e.target as HTMLInputElement).files?.[0] ?? null
  revoke(cover.previewUrl)
  cover.file = f
  cover.previewUrl = f ? URL.createObjectURL(f) : ''
}
function onBlockFile(b: ImageBlock, e: Event) {
  const f = (e.target as HTMLInputElement).files?.[0] ?? null
  revoke(b.previewUrl)
  b.file = f
  b.previewUrl = f ? URL.createObjectURL(f) : ''
}

const imageCount = computed(() => blocks.value.filter((b) => b.type === 'image').length)

function addText() {
  if (blocks.value.length < MAX_BLOCKS) blocks.value.push(newText())
}
function addImage() {
  if (blocks.value.length < MAX_BLOCKS && imageCount.value < MAX_IMAGES) blocks.value.push(newImage())
}
function move(i: number, delta: number) {
  const j = i + delta
  if (j < 0 || j >= blocks.value.length) return
  const arr = blocks.value
  const a = arr[i]!
  arr[i] = arr[j]!
  arr[j] = a
}
function remove(i: number) {
  const b = blocks.value[i]
  if (b?.type === 'image') revoke(b.previewUrl)
  blocks.value.splice(i, 1)
}

// ---- checks (friendly only; the server is authoritative) ----
const clean = (s: string) => s.replace(/\r\n?/g, '\n').trim()
const len = (s: string) => [...s].length

function validDate(iso: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  if (!m) return false
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const dt = new Date(Date.UTC(y, mo - 1, d))
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d
}

function checkImageFile(f: File | null, label: string, out: string[]) {
  if (!f) out.push(`${label}: choose an image`)
  else if (!ACCEPTED_TYPES.includes(f.type)) out.push(`${label}: must be a JPEG, PNG or WebP`)
  else if (f.size < 1 || f.size > MAX_IMAGE_BYTES) out.push(`${label}: must be under 5 MB`)
}

function check(): string[] {
  const out: string[] = []
  const t = clean(title.value)
  if (!t) out.push('Title is required')
  else if (t.includes('\n') || len(t) > 150) out.push('Title must be one line, up to 150 characters')
  else if (!/[a-z0-9]/i.test(t)) out.push('Title needs some letters or numbers')
  if (!validDate(date.value)) out.push('Choose a valid date')
  const ex = clean(excerpt.value)
  if (!ex) out.push('Excerpt is required')
  else if (ex.includes('\n') || len(ex) > 300) out.push('Excerpt must be one line, up to 300 characters')
  checkImageFile(cover.file, 'Cover image', out)

  const bs = blocks.value
  if (bs.length < 1 || bs.length > MAX_BLOCKS) out.push(`A post needs 1 to ${MAX_BLOCKS} blocks`)
  if (bs[0] && bs[0].type !== 'text') out.push('The first block must be text')
  if (bs.length && bs[bs.length - 1]!.type !== 'text') out.push('The last block must be text')
  bs.forEach((b, i) => {
    const n = i + 1
    if (b.type === 'text') {
      const x = clean(b.text)
      if (!x) out.push(`Block ${n}: text can't be empty`)
      else if (len(x) > 20000) out.push(`Block ${n}: text is over 20,000 characters`)
    } else {
      if (bs[i - 1]?.type === 'image') out.push(`Block ${n}: images can't be next to each other`)
      checkImageFile(b.file, `Block ${n} image`, out)
      const alt = clean(b.alt)
      if (!alt) out.push(`Block ${n}: alt text is required`)
      else if (len(alt) > 200) out.push(`Block ${n}: alt text is over 200 characters`)
      if (len(clean(b.caption)) > 200) out.push(`Block ${n}: caption is over 200 characters`)
    }
  })
  return out
}

function isoToDmy(iso: string): string {
  const [y, m, d] = iso.split('-')
  return `${d}-${m}-${y}`
}

async function submit() {
  serverError.value = ''
  published.value = null
  errors.value = check()
  if (errors.value.length) return

  const fd = new FormData()
  let n = 0
  const metaBlocks = blocks.value.map((b) => {
    if (b.type === 'text') return { type: 'text', text: clean(b.text) }
    const name = `img${n++}`
    fd.append(name, b.file as File)
    const out: Record<string, string> = { type: 'image', file: name, alt: clean(b.alt) }
    if (clean(b.caption)) out.caption = clean(b.caption)
    return out
  })
  fd.append(
    'meta',
    JSON.stringify({ title: clean(title.value), date: isoToDmy(date.value), excerpt: clean(excerpt.value), blocks: metaBlocks }),
  )
  fd.append('cover', cover.file as File)

  sending.value = true
  try {
    const res = await fetch('/api/posts', {
      method: 'POST',
      body: fd,
      headers: { 'X-Admin-Request': '1' },
      credentials: 'same-origin',
    })
    let data: unknown = null
    try {
      data = await res.json()
    } catch {
      /* non-JSON response */
    }
    const obj = (typeof data === 'object' && data !== null ? data : {}) as { error?: unknown; url?: unknown }
    if (res.status === 201 && typeof obj.url === 'string') {
      published.value = { url: obj.url }
      resetForm()
    } else if (res.status === 401) {
      serverError.value = 'Your session has expired. Reload the page to sign in again (your form will be lost).'
    } else {
      serverError.value = typeof obj.error === 'string' ? obj.error : `Something went wrong (${res.status})`
    }
  } catch {
    serverError.value = 'Could not reach the server. Check your connection, or reload to sign in again.'
  } finally {
    sending.value = false
  }
}

function resetForm() {
  revoke(cover.previewUrl)
  for (const b of blocks.value) if (b.type === 'image') revoke(b.previewUrl)
  title.value = ''
  date.value = today()
  excerpt.value = ''
  cover.file = null
  cover.previewUrl = ''
  blocks.value = [newText()]
  errors.value = []
  formKey.value++ // re-creates file inputs so they clear
}

// ---- preview (text only, like the public site) ----
function paragraphs(text: string): string[][] {
  return clean(text)
    .split(/\n{2,}/)
    .map((p) => p.split('\n'))
    .filter((p) => p.join('').trim() !== '')
}
const previewDate = computed(() => (validDate(date.value) ? isoToDmy(date.value) : ''))
const safeLink = (url: string) => (/^https:\/\//.test(url) ? url : '#')

const field =
  'block w-full rounded-lg border border-gray-300 bg-white px-3 py-2 focus:border-green-600 focus:outline-none focus:ring-1 focus:ring-green-600'
const btn = 'rounded-lg px-3 py-1.5 text-sm font-medium transition disabled:opacity-40'
const btnGhost = `${btn} border border-gray-300 bg-white text-gray-700 hover:bg-gray-100`
</script>

<template>
  <div class="mx-auto max-w-6xl px-6 py-8">
    <header class="mb-8 flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 pb-4">
      <h1 class="text-2xl font-bold text-green-700">Attain Renewables · New blog post</h1>
      <div class="flex items-center gap-4 text-sm text-gray-600">
        <span v-if="me.state === 'ok'">{{ me.email }}</span>
        <a href="/cdn-cgi/access/logout" class="text-green-700 hover:underline">Sign out</a>
      </div>
    </header>

    <div v-if="me.state === 'loading'" class="text-gray-500">Loading…</div>

    <div v-else-if="me.state === 'expired'" role="alert" class="rounded-lg border border-amber-300 bg-amber-50 p-6">
      <p class="mb-4 font-medium">Your session has expired.</p>
      <button type="button" :class="`${btn} bg-green-600 text-white hover:bg-green-700`" @click="reload">
        Reload
      </button>
    </div>

    <div v-else-if="me.state === 'forbidden'" role="alert" class="rounded-lg border border-red-300 bg-red-50 p-6">
      <p class="font-medium">This account isn't allowed.</p>
      <p class="mt-1 text-sm text-gray-600">Sign out and use an account that has been given access.</p>
    </div>

    <div v-else-if="me.state === 'error'" role="alert" class="rounded-lg border border-red-300 bg-red-50 p-6">
      <p class="mb-4 font-medium">Something went wrong loading your account.</p>
      <button type="button" :class="`${btn} bg-green-600 text-white hover:bg-green-700`" @click="reload">
        Reload
      </button>
    </div>

    <div v-else class="grid gap-10 lg:grid-cols-2">
      <form :key="formKey" class="space-y-6" novalidate @submit.prevent="submit">
        <div v-if="published" role="status" class="rounded-lg border border-green-300 bg-green-50 p-4">
          <p class="font-medium text-green-800">Published!</p>
          <p class="text-sm">
            <a :href="safeLink(published.url)" target="_blank" rel="noopener noreferrer" class="text-green-700 underline">{{
              published.url
            }}</a>
          </p>
        </div>

        <div>
          <label for="title" class="mb-1 block text-sm font-medium">Title</label>
          <input id="title" v-model="title" type="text" maxlength="150" :class="field" />
        </div>
        <div>
          <label for="date" class="mb-1 block text-sm font-medium">Date</label>
          <input id="date" v-model="date" type="date" :class="field" />
        </div>
        <div>
          <label for="excerpt" class="mb-1 block text-sm font-medium">Excerpt (shown on the blog list)</label>
          <input id="excerpt" v-model="excerpt" type="text" maxlength="300" :class="field" />
        </div>
        <div>
          <label for="cover" class="mb-1 block text-sm font-medium">Cover image (JPEG, PNG or WebP, up to 5 MB)</label>
          <input id="cover" type="file" :accept="ACCEPT" :class="field" @change="onCover" />
          <img v-if="cover.previewUrl" :src="cover.previewUrl" alt="Cover preview" class="mt-3 h-40 rounded-lg object-cover" />
        </div>

        <fieldset class="space-y-4">
          <legend class="mb-1 text-sm font-medium">Post content</legend>
          <div
            v-for="(b, i) in blocks"
            :key="b.id"
            class="rounded-lg border border-gray-200 bg-white p-4"
            :data-testid="`block-${i}`"
          >
            <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
              <span class="text-sm font-medium text-gray-600">{{ i + 1 }}. {{ b.type === 'text' ? 'Text' : 'Image' }}</span>
              <span class="flex gap-2">
                <button type="button" :class="btnGhost" :disabled="i === 0" :aria-label="`Move block ${i + 1} up`" @click="move(i, -1)">Up</button>
                <button type="button" :class="btnGhost" :disabled="i === blocks.length - 1" :aria-label="`Move block ${i + 1} down`" @click="move(i, 1)">Down</button>
                <button type="button" :class="btnGhost" :disabled="blocks.length === 1" :aria-label="`Remove block ${i + 1}`" @click="remove(i)">Remove</button>
              </span>
            </div>
            <textarea
              v-if="b.type === 'text'"
              v-model="b.text"
              rows="6"
              maxlength="20000"
              :aria-label="`Block ${i + 1} text`"
              placeholder="Write a paragraph. Leave a blank line to start another."
              :class="field"
            ></textarea>
            <div v-else class="space-y-3">
              <input type="file" :accept="ACCEPT" :aria-label="`Block ${i + 1} image file`" :class="field" @change="onBlockFile(b, $event)" />
              <img v-if="b.previewUrl" :src="b.previewUrl" alt="Image preview" class="max-h-48 rounded-lg" />
              <input v-model="b.alt" type="text" maxlength="200" placeholder="Alt text (required, describes the image)" :aria-label="`Block ${i + 1} alt text`" :class="field" />
              <input v-model="b.caption" type="text" maxlength="200" placeholder="Caption (optional)" :aria-label="`Block ${i + 1} caption`" :class="field" />
            </div>
          </div>
          <div class="flex flex-wrap gap-3">
            <button type="button" :class="btnGhost" :disabled="blocks.length >= MAX_BLOCKS" @click="addText">Add paragraph block</button>
            <button type="button" :class="btnGhost" :disabled="blocks.length >= MAX_BLOCKS || imageCount >= MAX_IMAGES" @click="addImage">Add image</button>
          </div>
          <p class="text-xs text-gray-500">Start and finish with text, and put text between images.</p>
        </fieldset>

        <div v-if="errors.length" role="alert" class="rounded-lg border border-red-300 bg-red-50 p-4 text-sm text-red-800">
          <ul class="list-disc pl-5">
            <li v-for="(e, i) in errors" :key="i">{{ e }}</li>
          </ul>
        </div>
        <div v-if="serverError" role="alert" class="rounded-lg border border-red-300 bg-red-50 p-4 text-sm text-red-800">
          {{ serverError }}
        </div>

        <button type="submit" :disabled="sending" :class="`${btn} bg-green-600 px-5 py-2.5 text-base text-white hover:bg-green-700`">
          {{ sending ? 'Publishing…' : 'Publish post' }}
        </button>
      </form>

      <section aria-label="Preview" class="lg:sticky lg:top-6 lg:self-start">
        <h2 class="mb-3 text-sm font-medium uppercase tracking-wide text-gray-500">Preview</h2>
        <article class="rounded-lg border border-gray-200 bg-white p-6">
          <h3 class="mb-2 text-3xl font-bold">{{ title || 'Post title' }}</h3>
          <p class="mb-8 text-gray-500">{{ previewDate }}</p>
          <img v-if="cover.previewUrl" :src="cover.previewUrl" alt="" class="mb-8 w-full rounded-lg" />
          <template v-for="b in blocks" :key="b.id">
            <template v-if="b.type === 'text'">
              <p v-for="(para, j) in paragraphs(b.text)" :key="j" class="mb-6 text-lg leading-relaxed text-gray-800">
                <template v-for="(line, k) in para" :key="k"><br v-if="k > 0" />{{ line }}</template>
              </p>
            </template>
            <figure v-else class="my-8">
              <img v-if="b.previewUrl" :src="b.previewUrl" :alt="b.alt" class="w-full rounded-lg" />
              <figcaption v-if="b.caption" class="mt-3 text-center text-sm text-gray-500">{{ b.caption }}</figcaption>
            </figure>
          </template>
        </article>
      </section>
    </div>
  </div>
</template>
