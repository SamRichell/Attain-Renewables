<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { LINKEDIN_URL_ERROR, parseLinkedInUrl } from '../../shared/linkedin'
import { errorMessage, readJson, WRITE_HEADERS } from './api'
import { buildBlocks, parseImportText } from './importText'
import { dateFromLinkedInUrl, todayIso } from './linkedin'
import { btn, field } from './styles'

const MAX_BLOCKS = 40
const MAX_IMAGE_BYTES = 5 * 1024 * 1024
const ACCEPT = 'image/jpeg,image/png,image/webp'
const ACCEPTED_TYPES = ACCEPT.split(',')

const link = ref('')
const text = ref('')
const stripHashtags = ref(true)
const title = ref('')
const date = ref(todayIso())
const excerpt = ref('')
const alt = ref('')
const picture = ref<{ file: File | null; previewUrl: string }>({ file: null, previewUrl: '' })

// A field stops following the pasted text once the admin edits it by hand.
const touched = { title: false, date: false, excerpt: false, alt: false }

const errors = ref<string[]>([])
const sending = ref(false)
const serverError = ref('')
const published = ref<{ url: string } | null>(null)
const formKey = ref(0)

const source = computed(() => parseLinkedInUrl(link.value))
const parsed = computed(() => parseImportText(text.value, stripHashtags.value))
const blocks = computed(() => buildBlocks(parsed.value.paragraphs, !!picture.value.file))

watch(
  parsed,
  (p) => {
    if (!touched.title) title.value = p.title
    if (!touched.excerpt) excerpt.value = p.excerpt
  },
  { immediate: true },
)
watch(link, (l) => {
  if (!touched.date) date.value = dateFromLinkedInUrl(l)
})
watch(title, (t) => {
  if (!touched.alt) alt.value = [...t].slice(0, 200).join('')
})

function revoke(url: string) {
  if (url.startsWith('blob:')) URL.revokeObjectURL(url)
}
onBeforeUnmount(() => revoke(picture.value.previewUrl))

function onPicture(e: Event) {
  const f = (e.target as HTMLInputElement).files?.[0] ?? null
  revoke(picture.value.previewUrl)
  picture.value = { file: f, previewUrl: f ? URL.createObjectURL(f) : '' }
}

// ---- checks (friendly only; the server is authoritative) ----
const len = (s: string) => [...s].length
function validDate(iso: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  if (!m) return false
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const dt = new Date(Date.UTC(y, mo - 1, d))
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d
}

function check(): string[] {
  const out: string[] = []
  if (!link.value.trim()) out.push('LinkedIn post link is required')
  else if (!source.value) out.push(LINKEDIN_URL_ERROR)
  if (!text.value.trim()) out.push('Post text is required')
  const t = title.value.trim()
  if (!t) out.push('Title is required (open Details to set one)')
  else if (t.includes('\n') || len(t) > 150) out.push('Title must be one line, up to 150 characters')
  else if (!/[a-z0-9]/i.test(t)) out.push('Title needs some letters or numbers')
  if (!validDate(date.value)) out.push('Choose a valid date')
  const ex = excerpt.value.trim()
  if (!ex) out.push('Excerpt is required (open Details to set one)')
  else if (ex.includes('\n') || len(ex) > 300) out.push('Excerpt must be one line, up to 300 characters')
  const f = picture.value.file
  if (f && !ACCEPTED_TYPES.includes(f.type)) out.push('Picture must be a JPEG, PNG or WebP')
  else if (f && (f.size < 1 || f.size > MAX_IMAGE_BYTES)) out.push('Picture must be under 5 MB')
  if (f && blocks.value.some((b) => b.type === 'image')) {
    const a = alt.value.trim()
    if (!a) out.push('Picture description (alt text) is required')
    else if (len(a) > 200) out.push('Picture description is over 200 characters')
  }
  if (blocks.value.length > MAX_BLOCKS) out.push(`The text is too long (more than ${MAX_BLOCKS} sections)`)
  if (blocks.value.some((b) => b.type === 'text' && len(b.text) > 20000)) out.push('One paragraph is over 20,000 characters')
  return out
}

const isoToDmy = (iso: string) => {
  const [y, m, d] = iso.split('-')
  return `${d}-${m}-${y}`
}

async function submit() {
  serverError.value = ''
  published.value = null
  errors.value = check()
  if (errors.value.length || !source.value) return

  const fd = new FormData()
  const pic = picture.value.file
  const metaBlocks = blocks.value.map((b) => {
    if (b.type === 'text') return { type: 'text', text: b.text }
    // The same file is the cover and the in-article picture.
    fd.append('img0', pic as File)
    return { type: 'image', file: 'img0', alt: alt.value.trim() }
  })
  const meta = {
    title: title.value.trim(),
    date: isoToDmy(date.value),
    excerpt: excerpt.value.trim(),
    blocks: metaBlocks,
    source: { type: 'linkedin', url: source.value },
  }
  fd.append('meta', JSON.stringify(meta))
  if (pic) fd.append('cover', pic)

  sending.value = true
  try {
    const res = await fetch('/api/posts', { method: 'POST', body: fd, headers: WRITE_HEADERS, credentials: 'same-origin' })
    const obj = await readJson(res)
    if (res.status === 201 && typeof obj.url === 'string') {
      published.value = { url: obj.url }
      resetForm()
    } else {
      serverError.value = errorMessage(res, obj)
    }
  } catch {
    serverError.value = 'Could not reach the server. Check your connection, or reload to sign in again.'
  } finally {
    sending.value = false
  }
}

function resetForm() {
  revoke(picture.value.previewUrl)
  picture.value = { file: null, previewUrl: '' }
  touched.title = touched.date = touched.excerpt = touched.alt = false
  link.value = ''
  text.value = ''
  stripHashtags.value = true
  title.value = ''
  excerpt.value = ''
  alt.value = ''
  date.value = todayIso()
  errors.value = []
  formKey.value++ // re-creates the file input so it clears
}

// ---- preview (text only, like the public site) ----
function paragraphs(t: string): string[][] {
  return t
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
          <a :href="safeLink(published.url)" target="_blank" rel="noopener noreferrer" class="text-green-700 underline">{{ published.url }}</a>
        </p>
      </div>

      <div>
        <label for="li-link" class="mb-1 block text-sm font-medium">LinkedIn post link</label>
        <input id="li-link" v-model="link" type="text" maxlength="500" placeholder="https://www.linkedin.com/posts/…" :class="field" />
        <p class="mt-1 text-xs text-gray-500">On LinkedIn: ••• → Copy link to post.</p>
      </div>

      <div>
        <label for="li-text" class="mb-1 block text-sm font-medium">Post text</label>
        <textarea id="li-text" v-model="text" rows="14" placeholder="Paste the text of the post here" :class="field"></textarea>
        <label class="mt-2 flex items-center gap-2 text-sm">
          <input v-model="stripHashtags" type="checkbox" />
          Remove hashtags at the end
        </label>
      </div>

      <div>
        <label for="li-picture" class="mb-1 block text-sm font-medium">Picture (optional; JPEG, PNG or WebP, up to 5 MB)</label>
        <input id="li-picture" type="file" :accept="ACCEPT" :class="field" @change="onPicture" />
        <p class="mt-1 text-xs text-gray-500">On LinkedIn: right-click the image → Save image. It becomes the list cover and the first picture in the article.</p>
        <input
          v-if="picture.file"
          v-model="alt"
          type="text"
          maxlength="200"
          aria-label="Picture description (alt text)"
          placeholder="Picture description (alt text)"
          :class="`${field} mt-3`"
          @input="touched.alt = true"
        />
      </div>

      <details class="rounded-lg border border-gray-200 bg-white p-4">
        <summary class="cursor-pointer text-sm font-medium">Details (title, date, excerpt)</summary>
        <div class="mt-4 space-y-4">
          <div>
            <label for="li-title" class="mb-1 block text-sm font-medium">Title</label>
            <input id="li-title" v-model="title" type="text" maxlength="150" :class="field" @input="touched.title = true" />
          </div>
          <div>
            <label for="li-date" class="mb-1 block text-sm font-medium">Date</label>
            <input id="li-date" v-model="date" type="date" :class="field" @input="touched.date = true" />
            <p class="mt-1 text-xs text-gray-500">Read from the link when possible.</p>
          </div>
          <div>
            <label for="li-excerpt" class="mb-1 block text-sm font-medium">Excerpt (shown on the blog list)</label>
            <input id="li-excerpt" v-model="excerpt" type="text" maxlength="300" :class="field" @input="touched.excerpt = true" />
          </div>
        </div>
      </details>

      <div v-if="errors.length" role="alert" class="rounded-lg border border-red-300 bg-red-50 p-4 text-sm text-red-800">
        <ul class="list-disc pl-5">
          <li v-for="(e, i) in errors" :key="i">{{ e }}</li>
        </ul>
      </div>
      <div v-if="serverError" role="alert" class="rounded-lg border border-red-300 bg-red-50 p-4 text-sm text-red-800">
        <p>{{ serverError }}</p>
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
        <img v-if="picture.previewUrl" :src="picture.previewUrl" alt="Cover preview" class="mb-8 w-full rounded-lg" />
        <template v-for="(b, i) in blocks" :key="i">
          <template v-if="b.type === 'text'">
            <p v-for="(para, j) in paragraphs(b.text)" :key="j" class="mb-6 text-lg leading-relaxed text-gray-800">
              <template v-for="(line, k) in para" :key="k"><br v-if="k > 0" />{{ line }}</template>
            </p>
          </template>
          <figure v-else class="my-8">
            <img v-if="picture.previewUrl" :src="picture.previewUrl" :alt="alt" class="w-full rounded-lg" />
          </figure>
        </template>
        <p v-if="source" class="mt-8">
          <a :href="source" target="_blank" rel="noopener noreferrer" class="font-medium text-green-600 hover:underline">View the original post on LinkedIn →</a>
        </p>
      </article>
    </section>
  </div>
</template>
