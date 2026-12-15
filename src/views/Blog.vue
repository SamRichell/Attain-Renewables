<template>
  <div>
    <!-- Page header -->
    <section class="bg-paper py-16">
      <div class="w-full max-w-screen-xl mx-auto px-6">
        <Eyebrow>Blog</Eyebrow>
        <h1 class="mt-4 text-4xl md:text-5xl font-semibold tracking-[-0.02em]">News and insights</h1>
        <p class="mt-4 max-w-2xl text-muted">Insights, news, and tips from the renewable energy world</p>
      </div>
    </section>

    <section class="py-16 md:py-20">
      <div class="w-full max-w-screen-xl mx-auto px-6">

        <!-- Error state -->
        <div v-if="error" class="py-12">
          <p class="text-red-700 mb-4">{{ error }}</p>
          <button
            @click="fetchPosts"
            class="h-11 px-5 rounded-sm font-medium bg-pine text-paper hover:bg-pine-700 transition-colors duration-150"
          >
            Retry
          </button>
        </div>

        <!-- Loading skeleton (3 cards) -->
        <div v-else-if="loading" class="grid md:grid-cols-2 lg:grid-cols-3 gap-8">
          <div v-for="n in 3" :key="n" class="border border-line-soft">
            <div class="w-full aspect-[16/10] bg-paper"></div>
            <div class="p-6">
              <div class="h-4 bg-paper mb-3 w-1/3"></div>
              <div class="h-6 bg-paper mb-3"></div>
              <div class="h-4 bg-paper mb-2"></div>
              <div class="h-4 bg-paper w-3/4"></div>
            </div>
          </div>
        </div>

        <!-- Posts grid -->
        <div v-else>
          <div class="grid md:grid-cols-2 lg:grid-cols-3 gap-8">
            <article
              v-for="post in paginatedPosts"
              :key="post.id"
              class="border border-line-soft bg-white flex flex-col"
            >
              <img
                :src="cardImage(post)"
                :alt="post.title"
                :class="isFallback(post) ? 'w-full aspect-[16/10] object-contain p-10 bg-paper' : 'w-full aspect-[16/10] object-cover'"
                @error="onImageError(post)"
              />
              <div class="p-6 flex flex-col flex-1">
                <p class="font-mono text-xs text-muted mb-3">{{ formatPostDate(post.date) }}</p>
                <h2 class="text-xl font-semibold mb-2">{{ post.title }}</h2>
                <p class="text-muted mb-5 flex-1">{{ post.excerpt }}</p>
                <router-link :to="`/blog/${post.slug}`" class="text-pine font-medium underline-offset-4 hover:underline">
                  Read more →
                </router-link>
              </div>
            </article>
          </div>

          <!-- Pagination controls -->
          <div v-if="totalPages > 1" class="flex flex-wrap items-center gap-2 mt-12">
            <button
              @click="goToPage(currentPage - 1)"
              :disabled="currentPage === 1"
              class="h-10 px-4 rounded-sm border border-line text-ink disabled:opacity-40 disabled:cursor-not-allowed hover:border-ink transition-colors duration-150"
            >
              ← Previous
            </button>

            <button
              v-for="page in totalPages"
              :key="page"
              @click="goToPage(page)"
              class="w-10 h-10 rounded-sm border font-mono text-sm transition-colors duration-150"
              :class="
                page === currentPage
                  ? 'bg-pine text-paper border-pine'
                  : 'border-line text-ink hover:border-ink'
              "
            >
              {{ page }}
            </button>

            <button
              @click="goToPage(currentPage + 1)"
              :disabled="currentPage === totalPages"
              class="h-10 px-4 rounded-sm border border-line text-ink disabled:opacity-40 disabled:cursor-not-allowed hover:border-ink transition-colors duration-150"
            >
              Next →
            </button>
          </div>

          <p v-if="totalPages > 1" class="font-mono text-xs text-muted mt-4">
            Page {{ currentPage }} of {{ totalPages }} — {{ allPosts.length }} posts total
          </p>
        </div>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { BLOG_BASE_URL, formatPostDate } from '../lib/blog'
import Eyebrow from '../components/Eyebrow.vue'

// Types for blog post metadata
interface BlogPost {
  id: number | string
  title: string
  slug: string
  date: string
  excerpt: string
  image: string
}

const POSTS_PER_PAGE = 6
const FALLBACK_IMAGE = '/logo.svg'

// Cards whose cover is missing (LinkedIn posts without a picture have image: "") or failed to load show
// the logo instead. Each card switches only once, so a failing fallback can never loop.
const failedImages = ref<Set<string>>(new Set())
const isFallback = (post: BlogPost) => !post.image || failedImages.value.has(post.slug)
const cardImage = (post: BlogPost) =>
  isFallback(post) ? FALLBACK_IMAGE : BLOG_BASE_URL + '/blog/images/' + post.slug
const onImageError = (post: BlogPost) => {
  if (failedImages.value.has(post.slug)) return
  failedImages.value = new Set(failedImages.value).add(post.slug)
}

const allPosts = ref<BlogPost[]>([])
const loading = ref(true)
const error = ref<string | null>(null)
const currentPage = ref(1)

let abortController: AbortController | null = null

// Fetch posts from R2
const fetchPosts = async () => {
  // Cancel any ongoing fetch
  if (abortController) {
    abortController.abort()
  }

  abortController = new AbortController()
  loading.value = true
  error.value = null

  const baseUrl = BLOG_BASE_URL
  if (!baseUrl) {
    error.value = 'Missing R2 base URL configuration'
    loading.value = false
    return
  }

  try {
    const response = await fetch(`${baseUrl}/blog/index.json`, {
      signal: abortController.signal,
    })

    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`)
    }

    const data = await response.json()
    // Assume the JSON is an array of BlogPost objects
    allPosts.value = data
    currentPage.value = 1 // Reset to first page on new data
  } catch (err) {
    if (err instanceof Error && err.name !== 'AbortError') {
      error.value = err.message || 'Failed to load blog posts'
      console.error('Fetch error:', err)
    }
  } finally {
    if (abortController && !abortController.signal.aborted) {
      loading.value = false
    }
  }
}

// Pagination computed
const totalPages = computed(() =>
  Math.max(1, Math.ceil(allPosts.value.length / POSTS_PER_PAGE))
)

const paginatedPosts = computed(() => {
  const start = (currentPage.value - 1) * POSTS_PER_PAGE
  return allPosts.value.slice(start, start + POSTS_PER_PAGE)
})

function goToPage(page: number) {
  if (page < 1 || page > totalPages.value) return
  currentPage.value = page
  window.scrollTo({ top: 0, behavior: 'smooth' })
}

// Lifecycle
onMounted(() => {
  fetchPosts()
})

onUnmounted(() => {
  if (abortController) {
    abortController.abort()
  }
})
</script>

