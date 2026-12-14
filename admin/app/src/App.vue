<script setup lang="ts">
import { onMounted, ref } from 'vue'
import EditPost from './EditPost.vue'
import LinkedInImport from './LinkedInImport.vue'
import NewBlog from './NewBlog.vue'
import PostsList from './PostsList.vue'
import type { Route } from './api'
import { btn, btnPrimary } from './styles'

const props = defineProps<{ route: Route }>()

const reload = () => window.location.reload()
const heading = { new: 'New blog post', linkedin: 'Import from LinkedIn', posts: 'All posts', edit: 'Edit post' }[props.route.name]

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

const navLink = (active: boolean) =>
  `rounded-lg px-3 py-1.5 text-sm font-medium ${active ? 'bg-green-100 text-green-800' : 'text-green-700 hover:bg-gray-100'}`
</script>

<template>
  <div class="mx-auto max-w-6xl px-6 py-8">
    <header class="mb-8 flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 pb-4">
      <h1 class="text-2xl font-bold text-green-700">Attain Renewables · {{ heading }}</h1>
      <nav class="flex items-center gap-1" aria-label="Admin">
        <a href="/newblog" :class="navLink(route.name === 'new')" :aria-current="route.name === 'new' ? 'page' : undefined">New post</a>
        <a href="/linkedin" :class="navLink(route.name === 'linkedin')" :aria-current="route.name === 'linkedin' ? 'page' : undefined">Import from LinkedIn</a>
        <a href="/posts" :class="navLink(route.name === 'posts')" :aria-current="route.name === 'posts' ? 'page' : undefined">All posts</a>
      </nav>
      <div class="flex items-center gap-4 text-sm text-gray-600">
        <span v-if="me.state === 'ok'">{{ me.email }}</span>
        <a href="/cdn-cgi/access/logout" class="text-green-700 hover:underline">Sign out</a>
      </div>
    </header>

    <div v-if="me.state === 'loading'" class="text-gray-500">Loading…</div>

    <div v-else-if="me.state === 'expired'" role="alert" class="rounded-lg border border-amber-300 bg-amber-50 p-6">
      <p class="mb-4 font-medium">Your session has expired.</p>
      <button type="button" :class="`${btn} ${btnPrimary}`" @click="reload">Reload</button>
    </div>

    <div v-else-if="me.state === 'forbidden'" role="alert" class="rounded-lg border border-red-300 bg-red-50 p-6">
      <p class="font-medium">This account isn't allowed.</p>
      <p class="mt-1 text-sm text-gray-600">Sign out and use an account that has been given access.</p>
    </div>

    <div v-else-if="me.state === 'error'" role="alert" class="rounded-lg border border-red-300 bg-red-50 p-6">
      <p class="mb-4 font-medium">Something went wrong loading your account.</p>
      <button type="button" :class="`${btn} ${btnPrimary}`" @click="reload">Reload</button>
    </div>

    <template v-else>
      <NewBlog v-if="route.name === 'new'" />
      <LinkedInImport v-else-if="route.name === 'linkedin'" />
      <PostsList v-else-if="route.name === 'posts'" />
      <EditPost v-else :slug="route.slug" />
    </template>
  </div>
</template>
