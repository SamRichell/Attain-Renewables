<template>
  <div class="container mx-auto px-6 py-12">
    <!-- Loading skeleton -->
    <div v-if="loading" class="max-w-3xl mx-auto">
      <div class="animate-pulse">
        <div class="h-6 bg-gray-200 rounded w-32 mb-6"></div>
        <div class="h-10 bg-gray-200 rounded w-3/4 mb-2"></div>
        <div class="h-5 bg-gray-200 rounded w-1/4 mb-10"></div>
        <div class="space-y-3">
          <div class="h-4 bg-gray-200 rounded"></div>
          <div class="h-4 bg-gray-200 rounded w-5/6"></div>
          <div class="h-4 bg-gray-200 rounded w-4/5"></div>
        </div>
      </div>
    </div>

    <!-- Fetch error (non‑404) -->
    <div v-else-if="error && !isNotFound" class="text-center py-12">
      <p class="text-red-600 mb-4">{{ error }}</p>
      <button
        @click="fetchPost"
        class="px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 transition"
      >
        Retry
      </button>
    </div>

    <!-- Post not found (404 or falsy post after fetch) -->
    <div v-else-if="isNotFound || (!loading && !post)" class="text-center py-12">
      <h2 class="text-2xl font-bold mb-3">Post not found</h2>
      <router-link to="/blog" class="text-green-600 hover:underline">Return to blog</router-link>
    </div>

    <!-- Success: full post -->
    <div v-else-if="post" class="max-w-3xl mx-auto">
      <router-link to="/blog" class="text-green-600 hover:underline mb-6 inline-block font-medium">
        ← Back to blog
      </router-link>
      <h1 class="text-4xl font-bold mb-2">{{ post.title }}</h1>
      <p class="text-gray-500 mb-10">{{ post.date }}</p>
      <div v-if="post.blocks && post.blocks.length">
        <template v-for="(block, i) in post.blocks" :key="i">
          <template v-if="block.type === 'text'">
            <p
              v-for="(para, j) in splitParagraphs(block.text)"
              :key="j"
              class="text-lg leading-relaxed text-gray-800 mb-6"
            >
              <template v-for="(line, k) in para.split('\n')" :key="k"><br v-if="k > 0" />{{ line }}</template>
            </p>
          </template>
          <figure v-else-if="block.type === 'image'" class="my-10">
            <img
              :src="resolveBlogImage(block.src)"
              :alt="block.alt ?? ''"
              loading="lazy"
              class="w-full rounded-lg"
            />
            <figcaption v-if="block.caption" class="mt-3 text-sm text-gray-500 text-center">
              {{ block.caption }}
            </figcaption>
          </figure>
        </template>
      </div>
      <template v-else>
        <div class="prose prose-lg max-w-none mb-4" v-html="post.content"></div>
        <img :src="BLOG_BASE_URL + '/blog/images/' + post.slug" :alt="post.title" class="w-full object-cover" />
      </template>
      <p v-if="linkedinHref" class="mt-10">
        <a :href="linkedinHref" target="_blank" rel="noopener noreferrer" class="text-green-600 hover:underline font-medium">
          View the original post on LinkedIn →
        </a>
      </p>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { useRoute } from 'vue-router'
import { BLOG_BASE_URL, resolveBlogImage } from '../lib/blog'

interface TextBlock {
  type: 'text'
  text: string
}

interface ImageBlock {
  type: 'image'
  src: string
  alt?: string
  caption?: string
}

interface BlogPost {
  title: string
  slug: string
  date: string
  content?: string
  blocks?: (TextBlock | ImageBlock)[]
  source?: { type: string; url: string }
}

// Defence in depth: the post JSON is data from a bucket, so the link is re-checked here and an unchecked
// URL is never bound to href (which would allow javascript: links).
const linkedinHref = computed(() => {
  const s = post.value?.source
  if (!s || s.type !== 'linkedin' || typeof s.url !== 'string') return null
  try {
    const u = new URL(s.url)
    const ok =
      u.protocol === 'https:' &&
      (u.hostname === 'www.linkedin.com' || u.hostname === 'linkedin.com') &&
      u.username === '' &&
      u.password === '' &&
      u.port === ''
    return ok ? u.href : null
  } catch {
    return null
  }
})

const splitParagraphs = (text: string) =>
  text
    .trim()
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean)

const route = useRoute()
const slug = route.params.slug as string

const post = ref<BlogPost | null>(null)
const loading = ref(true)
const error = ref<string | null>(null)
const isNotFound = ref(false)

let abortController: AbortController | null = null

const fetchPost = async () => {
  // Cancel any ongoing request
  if (abortController) {
    abortController.abort()
  }

  abortController = new AbortController()
  loading.value = true
  error.value = null
  isNotFound.value = false
  post.value = null

  const baseUrl = BLOG_BASE_URL
  if (!baseUrl) {
    error.value = 'Missing R2 base URL configuration'
    loading.value = false
    return
  }

  try {
    const url = `${baseUrl}/blog/posts/${slug}.json`
    const response = await fetch(url, {
      signal: abortController.signal,
    })

    if (response.status === 404) {
      isNotFound.value = true
      return
    }

    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`)
    }

    const data = await response.json()
    post.value = data
  } catch (err) {
    if (err instanceof Error && err.name !== 'AbortError') {
      error.value = err.message || 'Failed to load post'
      console.error('Fetch error:', err)
    }
  } finally {
    if (abortController && !abortController.signal.aborted) {
      loading.value = false
    }
  }
}

onMounted(() => {
  fetchPost()
})

onUnmounted(() => {
  if (abortController) {
    abortController.abort()
  }
})
</script>