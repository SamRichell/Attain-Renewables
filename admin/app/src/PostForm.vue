<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, ref } from 'vue'
import { coverUrl, errorMessage, imageUrl, readJson, WRITE_HEADERS, type LoadedPost } from './api'
import { LINKEDIN_URL_ERROR, parseLinkedInUrl } from '../../shared/linkedin'
import { legacyToTextBlocks } from './legacy'
import { btn, btnGhost, field } from './styles'

const props = defineProps<{ mode: 'create' | 'edit'; post?: LoadedPost }>()
const emit = defineEmits<{ (e: 'saved', url: string): void }>()
const editing = props.mode === 'edit'
const slug = props.post?.slug ?? ''

const MAX_BLOCKS = 40
const MAX_IMAGES = 20
const MAX_IMAGE_BYTES = 5 * 1024 * 1024
const ACCEPT = 'image/jpeg,image/png,image/webp'
const ACCEPTED_TYPES = ACCEPT.split(',')

type TextBlock = { id: number; type: 'text'; text: string }
type ImageBlock = {
  id: number
  type: 'image'
  /** Stored `src` of an image already in the post (edit only); '' for a new upload. */
  existing: string
  file: File | null
  previewUrl: string
  alt: string
  caption: string
}
type Block = TextBlock | ImageBlock

let nextId = 1
const newText = (): TextBlock => ({ id: nextId++, type: 'text', text: '' })
const newImage = (): ImageBlock => ({ id: nextId++, type: 'image', existing: '', file: null, previewUrl: '', alt: '', caption: '' })

function today(): string {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

const reload = () => window.location.reload()

// ---- form state ----
const dmyToIso = (dmy: string) => {
  const m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(dmy)
  return m ? `${m[3]}-${m[2]}-${m[1]}` : ''
}

function initialBlocks(): Block[] {
  const p = props.post
  if (!p) return [newText()]
  if (p.blocks) {
    const out: Block[] = p.blocks.map((b) =>
      b.type === 'text'
        ? { ...newText(), text: b.text }
        : { ...newImage(), existing: b.src, previewUrl: imageUrl(b.src), alt: b.alt, caption: b.caption ?? '' },
    )
    return out.length ? out : [newText()]
  }
  // Legacy post: HTML turned into plain text for display only (DOMParser + textContent).
  return legacyToTextBlocks(p.content ?? '').map((t) => ({ ...newText(), text: t }))
}
const isLegacy = !!props.post && !props.post.blocks

const title = ref(props.post?.title ?? '')
const date = ref(props.post ? dmyToIso(props.post.date) : today())
const excerpt = ref(props.post?.excerpt ?? '')
const sourceUrl = ref(props.post?.source?.url ?? '')
/** Normalised link, or null when the field is empty or not a valid LinkedIn post link. */
const validSource = computed(() => parseLinkedInUrl(sourceUrl.value))
// previewUrl is a blob: URL for a newly chosen file (revoked when replaced).
const cover = reactive<{ file: File | null; previewUrl: string }>({ file: null, previewUrl: '' })
const currentCover = editing ? coverUrl(slug) : ''
const blocks = ref<Block[]>(initialBlocks())
const conflict = ref(false)
const errors = ref<string[]>([])
const sending = ref(false)
const serverError = ref('')
const published = ref<{ url: string } | null>(null)
const formKey = ref(0)

function revoke(url: string) {
  if (url.startsWith('blob:')) URL.revokeObjectURL(url)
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
  if (sourceUrl.value.trim() && !validSource.value) out.push(LINKEDIN_URL_ERROR)
  // A cover is optional only for a new post with a valid LinkedIn link (the server enforces the same).
  if ((!editing && !validSource.value) || cover.file) checkImageFile(cover.file, 'Cover image', out)

  const bs = blocks.value
  if (imageCount.value > MAX_IMAGES) out.push(`At most ${MAX_IMAGES} images are allowed`)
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
      if (!b.existing) checkImageFile(b.file, `Block ${n} image`, out)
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
  conflict.value = false
  published.value = null
  errors.value = check()
  if (errors.value.length) return

  const fd = new FormData()
  let n = 0
  const metaBlocks = blocks.value.map((b) => {
    if (b.type === 'text') return { type: 'text', text: clean(b.text) }
    const out: Record<string, string> = { type: 'image', alt: clean(b.alt) }
    if (b.existing) {
      out.existing = b.existing
    } else {
      const name = `img${n++}`
      fd.append(name, b.file as File)
      out.file = name
    }
    if (clean(b.caption)) out.caption = clean(b.caption)
    return out
  })
  const meta: Record<string, unknown> = {
    title: clean(title.value),
    date: isoToDmy(date.value),
    excerpt: clean(excerpt.value),
    blocks: metaBlocks,
  }
  if (validSource.value) meta.source = { type: 'linkedin', url: validSource.value }
  if (editing) meta.version = props.post?.version
  fd.append('meta', JSON.stringify(meta))
  if (cover.file) fd.append('cover', cover.file)

  sending.value = true
  try {
    const res = await fetch(editing ? `/api/posts/${slug}` : '/api/posts', {
      method: editing ? 'PUT' : 'POST',
      body: fd,
      headers: WRITE_HEADERS,
      credentials: 'same-origin',
    })
    const obj = await readJson(res)
    if ((res.status === 201 || res.status === 200) && typeof obj.url === 'string') {
      if (editing) emit('saved', obj.url)
      else {
        published.value = { url: obj.url }
        resetForm()
      }
    } else {
      if (editing && res.status === 409) conflict.value = true
      serverError.value = errorMessage(res, obj)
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
  sourceUrl.value = ''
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

</script>

<template>
  <div class="grid gap-10 lg:grid-cols-2">
    <form :key="formKey" class="space-y-6" novalidate @submit.prevent="submit">
      <div v-if="published" role="status" class="rounded-lg border border-green-300 bg-green-50 p-4">
        <p class="font-medium text-green-800">Published!</p>
        <p class="text-sm">
          <a :href="safeLink(published.url)" target="_blank" rel="noopener noreferrer" class="text-green-700 underline">{{
            published.url
          }}</a>
        </p>
      </div>

      <div v-if="isLegacy" role="note" class="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
        This older post will be saved in the new format. Its picture will remain the list cover. Add image sections if you want pictures in the article.
      </div>

      <div>
        <label for="title" class="mb-1 block text-sm font-medium">Title</label>
        <input id="title" v-model="title" type="text" maxlength="150" :class="field" />
        <p v-if="editing" class="mt-1 text-xs text-gray-500">The web address of this post stays the same, even if you change the title.</p>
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
        <label for="cover" class="mb-1 block text-sm font-medium">
          {{
            editing
              ? 'Replace cover (optional; JPEG, PNG or WebP, up to 5 MB)'
              : validSource
                ? 'Cover image (optional with a LinkedIn link; JPEG, PNG or WebP, up to 5 MB)'
                : 'Cover image (JPEG, PNG or WebP, up to 5 MB)'
          }}
        </label>
        <div v-if="editing && !cover.previewUrl && currentCover" class="mb-3">
          <p class="mb-1 text-xs text-gray-500">Current cover</p>
          <img :src="currentCover" alt="Current cover" class="h-40 rounded-lg object-cover" />
        </div>
        <input id="cover" type="file" :accept="ACCEPT" :class="field" @change="onCover" />
        <img v-if="cover.previewUrl" :src="cover.previewUrl" alt="Cover preview" class="mt-3 h-40 rounded-lg object-cover" />
      </div>

      <div>
        <label for="source" class="mb-1 block text-sm font-medium">LinkedIn post link (optional)</label>
        <input id="source" v-model="sourceUrl" type="text" maxlength="500" placeholder="https://www.linkedin.com/posts/…" :class="field" />
        <p class="mt-1 text-xs text-gray-500">Shows "View the original post on LinkedIn" under the article. Empty it to remove the link.</p>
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
            <input v-if="!b.existing" type="file" :accept="ACCEPT" :aria-label="`Block ${i + 1} image file`" :class="field" @change="onBlockFile(b, $event)" />
            <p v-else class="text-xs text-gray-500">Current picture (to change it, remove this block and add a new image)</p>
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
        <p>{{ serverError }}</p>
        <button v-if="conflict" type="button" :class="`${btn} mt-3 bg-green-600 text-white hover:bg-green-700`" @click="reload">Reload</button>
      </div>

      <button type="submit" :disabled="sending" :class="`${btn} bg-green-600 px-5 py-2.5 text-base text-white hover:bg-green-700`">
        {{ sending ? (editing ? 'Saving…' : 'Publishing…') : editing ? 'Save changes' : 'Publish post' }}
      </button>
    </form>

    <section aria-label="Preview" class="lg:sticky lg:top-6 lg:self-start">
      <h2 class="mb-3 text-sm font-medium uppercase tracking-wide text-gray-500">Preview</h2>
      <article class="rounded-lg border border-gray-200 bg-white p-6">
        <h3 class="mb-2 text-3xl font-bold">{{ title || 'Post title' }}</h3>
        <p class="mb-8 text-gray-500">{{ previewDate }}</p>
        <img v-if="cover.previewUrl || (editing && currentCover)" :src="cover.previewUrl || currentCover" alt="" class="mb-8 w-full rounded-lg" />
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
        <p v-if="validSource" class="mt-8">
          <a :href="validSource" target="_blank" rel="noopener noreferrer" class="font-medium text-green-600 hover:underline">View the original post on LinkedIn →</a>
        </p>
      </article>
    </section>
  </div>
</template>
