<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from 'vue'
import { errorMessage, readJson, WRITE_HEADERS, type PostSummary } from './api'
import { btn, btnDanger, btnGhost, field } from './styles'

const state = ref<'loading' | 'ok' | 'error'>('loading')
const loadError = ref('')
const posts = ref<PostSummary[]>([])
const result = ref<{ kind: 'ok' | 'error'; text: string } | null>(null)

const str = (v: unknown) => (typeof v === 'string' ? v : '')

async function load() {
  try {
    const res = await fetch('/api/posts', { credentials: 'same-origin', headers: { Accept: 'application/json' } })
    if (!res.ok) {
      loadError.value = errorMessage(res, await readJson(res))
      state.value = 'error'
      return
    }
    const data: unknown = await res.json()
    posts.value = Array.isArray(data)
      ? data.map((p: Record<string, unknown>) => ({ slug: str(p.slug), title: str(p.title), date: str(p.date), excerpt: str(p.excerpt) }))
      : []
    state.value = 'ok'
  } catch {
    loadError.value = 'Could not reach the server. Check your connection, or reload to sign in again.'
    state.value = 'error'
  }
}
onMounted(load)

const ts = (dmy: string) => {
  const m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(dmy)
  return m ? Date.UTC(Number(m[3]), Number(m[2]) - 1, Number(m[1])) : 0
}
const sorted = computed(() => [...posts.value].sort((a, b) => ts(b.date) - ts(a.date)))

// ---- delete dialog ----
const target = ref<PostSummary | null>(null)
const typed = ref('')
const deleting = ref(false)
const dialogError = ref('')
const confirmInput = ref<HTMLInputElement | null>(null)

const canDelete = computed(() => {
  const t = typed.value.trim()
  return !!target.value && !deleting.value && (t === 'delete' || (target.value.title !== '' && t === target.value.title))
})

async function ask(p: PostSummary) {
  target.value = p
  typed.value = ''
  dialogError.value = ''
  await nextTick()
  confirmInput.value?.focus()
}
function cancel() {
  if (!deleting.value) target.value = null
}

async function confirmDelete() {
  const p = target.value
  if (!p || !canDelete.value) return
  deleting.value = true
  dialogError.value = ''
  try {
    const res = await fetch(`/api/posts/${p.slug}`, {
      method: 'DELETE',
      headers: { ...WRITE_HEADERS, 'Content-Type': 'application/json' },
      body: JSON.stringify({ confirm: p.slug }),
      credentials: 'same-origin',
    })
    const data = await readJson(res)
    if (res.ok) {
      target.value = null
      result.value = { kind: 'ok', text: `"${p.title}" was deleted. It no longer appears on the website.` }
      await load()
    } else {
      dialogError.value = errorMessage(res, data)
      if (res.status === 500 || res.status === 404) await load() // the post may already be hidden
    }
  } catch {
    dialogError.value = 'Could not reach the server. Check your connection, or reload to sign in again.'
  } finally {
    deleting.value = false
  }
}
</script>

<template>
  <div>
    <div
      v-if="result"
      :role="result.kind === 'ok' ? 'status' : 'alert'"
      :class="`mb-6 rounded-lg border p-4 text-sm ${result.kind === 'ok' ? 'border-green-300 bg-green-50 text-green-800' : 'border-red-300 bg-red-50 text-red-800'}`"
    >
      {{ result.text }}
    </div>

    <div v-if="state === 'loading'" class="text-gray-500">Loading…</div>
    <div v-else-if="state === 'error'" role="alert" class="rounded-lg border border-red-300 bg-red-50 p-6">
      <p class="mb-4 font-medium">{{ loadError }}</p>
      <button type="button" :class="`${btn} bg-green-600 text-white hover:bg-green-700`" @click="load">Try again</button>
    </div>
    <p v-else-if="sorted.length === 0" class="text-gray-500">There are no posts yet.</p>
    <table v-else class="w-full overflow-hidden rounded-lg border border-gray-200 bg-white text-left text-sm">
      <thead class="bg-gray-100 text-xs uppercase tracking-wide text-gray-500">
        <tr>
          <th scope="col" class="px-4 py-3">Date</th>
          <th scope="col" class="px-4 py-3">Title</th>
          <th scope="col" class="px-4 py-3">Slug</th>
          <th scope="col" class="px-4 py-3"><span class="sr-only">Actions</span></th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="p in sorted" :key="p.slug" class="border-t border-gray-200" :data-testid="`post-${p.slug}`">
          <td class="whitespace-nowrap px-4 py-3 text-gray-600">{{ p.date }}</td>
          <td class="px-4 py-3 font-medium">{{ p.title }}</td>
          <td class="px-4 py-3 text-gray-500">{{ p.slug }}</td>
          <td class="whitespace-nowrap px-4 py-3 text-right">
            <a :href="`/edit/${p.slug}`" :class="`${btnGhost} mr-2 inline-block`" :aria-label="`Edit ${p.title}`">Edit</a>
            <button type="button" :class="`${btn} border border-red-300 bg-white text-red-700 hover:bg-red-50`" :aria-label="`Delete ${p.title}`" @click="ask(p)">
              Delete
            </button>
          </td>
        </tr>
      </tbody>
    </table>

    <div
      v-if="target"
      class="fixed inset-0 z-10 flex items-center justify-center bg-black/40 p-4"
      @keydown.esc="cancel"
    >
      <div role="dialog" aria-modal="true" aria-labelledby="delete-title" class="w-full max-w-md rounded-lg bg-white p-6 shadow-xl">
        <h2 id="delete-title" class="mb-2 text-lg font-bold">Delete “{{ target.title }}”?</h2>
        <p class="mb-4 text-sm text-gray-700">
          It will disappear from the website. It can be recovered from the trash by a developer for a limited time.
        </p>
        <label for="confirm-text" class="mb-1 block text-sm font-medium">Type the post's title, or the word <code>delete</code>, to confirm</label>
        <input id="confirm-text" ref="confirmInput" v-model="typed" type="text" autocomplete="off" :class="field" @keydown.enter.prevent="confirmDelete" />
        <p v-if="dialogError" role="alert" class="mt-3 rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-800">{{ dialogError }}</p>
        <div class="mt-5 flex justify-end gap-3">
          <button type="button" :class="btnGhost" :disabled="deleting" @click="cancel">Cancel</button>
          <button type="button" :class="`${btn} ${btnDanger}`" :disabled="!canDelete" @click="confirmDelete">
            {{ deleting ? 'Deleting…' : 'Delete post' }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
