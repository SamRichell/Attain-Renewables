<template>
  <div class="w-full max-w-[720px] mx-auto px-6 py-12 md:py-16">
    <!-- Loading skeleton -->
    <div v-if="loading">
      <div class="h-5 bg-paper w-24 mb-8"></div>
      <div class="h-12 bg-paper w-3/4 mb-4"></div>
      <div class="h-4 bg-paper w-1/4 mb-10"></div>
      <div class="space-y-3">
        <div class="h-4 bg-paper"></div>
        <div class="h-4 bg-paper w-5/6"></div>
        <div class="h-4 bg-paper w-4/5"></div>
      </div>
    </div>

    <!-- Fetch error (non‑404) -->
    <div v-else-if="error && !isNotFound" class="py-12">
      <p class="text-red-700 mb-4">{{ error }}</p>
      <button
        @click="fetchPost"
        class="h-11 px-5 rounded-sm font-medium bg-pine text-paper hover:bg-pine-700 transition-colors duration-150"
      >
        Retry
      </button>
    </div>

    <!-- Post not found (404 or falsy post after fetch) -->
    <div v-else-if="isNotFound || (!loading && !post)" class="py-12">
      <h2 class="text-3xl font-semibold tracking-[-0.015em] mb-4">Post not found</h2>
      <router-link to="/blog" class="text-pine font-medium underline-offset-4 hover:underline">← Return to blog</router-link>
    </div>

    <!-- Success: full post -->
    <div v-else-if="post">
      <router-link to="/blog" class="text-pine font-medium underline-offset-4 hover:underline mb-8 inline-block">
        ← All posts
      </router-link>
      <h1 class="text-4xl md:text-5xl font-semibold tracking-[-0.02em]">{{ post.title }}</h1>
      <p class="font-mono text-sm text-muted mt-4 mb-10">{{ formatPostDate(post.date) }}</p>
      <div v-if="post.blocks && post.blocks.length">
        <template v-for="(block, i) in post.blocks" :key="i">
          <template v-if="block.type === 'text'">
            <p
              v-for="(para, j) in splitParagraphs(block.text)"
              :key="j"
              class="text-[18px] leading-[1.75] text-ink mb-6"
            >
              <template v-for="(line, k) in para.split('\n')" :key="k"><br v-if="k > 0" />{{ line }}</template>
            </p>
          </template>
          <figure v-else-if="block.type === 'image'" class="my-10">
            <img
              :src="resolveBlogImage(block.src)"
              :alt="block.alt ?? ''"
              loading="lazy"
              class="w-full"
            />
            <figcaption v-if="block.caption" class="mt-3 text-sm text-muted">
              {{ block.caption }}
            </figcaption>
          </figure>
        </template>
      </div>
      <template v-else>
        <div class="legacy-post mb-4" v-html="post.content"></div>
        <img :src="BLOG_BASE_URL + '/blog/images/' + post.slug" :alt="post.title" class="w-full object-cover" />
      </template>
      <p v-if="linkedinHref" class="border-t border-line-soft pt-6 mt-12">
        <a :href="linkedinHref" target="_blank" rel="noopener noreferrer" class="text-pine font-medium underline-offset-4 hover:underline">
          View the original post on LinkedIn →
        </a>
      </p>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch, onMounted, onUnmounted } from 'vue'
import { useRoute } from 'vue-router'
import { BLOG_BASE_URL, resolveBlogImage, formatPostDate } from '../lib/blog'
import { setSeo } from '../lib/seo'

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

// SEO only: title and description come from the loaded post
watch(
  () => [post.value, isNotFound.value] as const,
  ([p, missing]) => {
    const path = `/blog/${slug}`
    if (missing) return setSeo({ title: 'Post not found', path, noindex: true })
    if (!p) return
    const firstText =
      p.blocks?.find((b): b is TextBlock => b.type === 'text')?.text ?? p.content?.replace(/<[^>]*>/g, ' ') ?? ''
    const summary = firstText.replace(/\s+/g, ' ').trim()
    setSeo({
      title: p.title,
      description: summary ? (summary.length > 155 ? summary.slice(0, 152).trimEnd() + '...' : summary) : undefined,
      path,
    })
  }
)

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

<style scoped>
/* Legacy posts are stored as HTML strings, so their paragraphs are styled from here */
.legacy-post :deep(p) {
  font-size: 18px;
  line-height: 1.75;
  margin-bottom: 1.5rem;
}
.legacy-post :deep(img) {
  width: 100%;
}
</style>
