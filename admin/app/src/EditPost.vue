<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { errorMessage, readJson, type LoadedBlock, type LoadedPost } from './api'
import PostForm from './PostForm.vue'
import { btn, btnPrimary } from './styles'

const props = defineProps<{ slug: string }>()

const state = ref<'loading' | 'ok' | 'missing' | 'error'>('loading')
const message = ref('')
const post = ref<LoadedPost | null>(null)
const savedUrl = ref('')
const formKey = ref(0)

const str = (v: unknown) => (typeof v === 'string' ? v : '')

async function load() {
  try {
    const res = await fetch(`/api/posts/${props.slug}`, { credentials: 'same-origin', headers: { Accept: 'application/json' } })
    const data = await readJson(res)
    if (res.status === 404) {
      state.value = 'missing'
      return
    }
    if (!res.ok || typeof data.version !== 'string') {
      message.value = errorMessage(res, data)
      state.value = 'error'
      return
    }
    const blocks = Array.isArray(data.blocks)
      ? (data.blocks as Record<string, unknown>[]).map((b): LoadedBlock =>
          b.type === 'image'
            ? { type: 'image', src: str(b.src), alt: str(b.alt), ...(typeof b.caption === 'string' ? { caption: b.caption } : {}) }
            : { type: 'text', text: str(b.text) },
        )
      : undefined
    const src = typeof data.source === 'object' && data.source !== null ? (data.source as Record<string, unknown>) : null
    post.value = {
      slug: props.slug,
      title: str(data.title),
      date: str(data.date),
      excerpt: str(data.excerpt),
      version: data.version,
      ...(src && src.type === 'linkedin' && typeof src.url === 'string' ? { source: { type: 'linkedin' as const, url: src.url } } : {}),
      ...(blocks ? { blocks } : { content: str(data.content) }),
    }
    formKey.value++
    state.value = 'ok'
  } catch {
    message.value = 'Could not reach the server. Check your connection, or reload to sign in again.'
    state.value = 'error'
  }
}

onMounted(load)

// After a save, reload so the form holds the new version (and the new image names).
async function onSaved(url: string) {
  savedUrl.value = url
  await load()
}
const safeLink = (url: string) => (/^https:\/\//.test(url) ? url : '#')
</script>

<template>
  <div v-if="state === 'loading'" class="text-gray-500">Loading…</div>
  <div v-else-if="state === 'missing'" role="alert" class="rounded-lg border border-amber-300 bg-amber-50 p-6">
    <p class="mb-4 font-medium">That post doesn't exist (it may have been deleted).</p>
    <a href="/posts" :class="`${btn} ${btnPrimary} inline-block`">Back to all posts</a>
  </div>
  <div v-else-if="state === 'error'" role="alert" class="rounded-lg border border-red-300 bg-red-50 p-6">
    <p class="mb-4 font-medium">{{ message }}</p>
    <button type="button" :class="`${btn} ${btnPrimary}`" @click="load">Try again</button>
  </div>
  <div v-else-if="post">
    <div v-if="savedUrl" role="status" class="mb-6 rounded-lg border border-green-300 bg-green-50 p-4">
      <p class="font-medium text-green-800">Saved!</p>
      <p class="text-sm">
        <a :href="safeLink(savedUrl)" target="_blank" rel="noopener noreferrer" class="text-green-700 underline">{{ savedUrl }}</a>
      </p>
    </div>
    <PostForm :key="formKey" mode="edit" :post="post" @saved="onSaved" />
  </div>
</template>
