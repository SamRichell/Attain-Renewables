<template>
  <header
    class="fixed top-0 left-0 right-0 z-50 h-[72px] transition-colors duration-150"
    :class="isTransparent ? 'bg-transparent' : 'bg-white border-b border-line-soft'"
  >
    <nav class="w-full max-w-screen-xl mx-auto px-6 h-full flex justify-between items-center">
      <router-link to="/" class="shrink-0" aria-label="Attain Renewables home">
        <img :src="logoSrc" class="h-9 xl:h-10 w-auto block" alt="Attain Renewables" />
      </router-link>

      <!-- Desktop nav -->
      <div class="hidden md:flex items-center gap-8">
        <router-link
          v-for="link in navLinks"
          :key="link.to"
          :to="link.to"
          class="relative text-[15px] font-medium transition-colors duration-150"
          :class="[
            isTransparent ? 'text-paper' : 'text-ink',
            isActive(link.to) ? 'opacity-100' : 'opacity-70 hover:opacity-100',
          ]"
        >
          {{ link.label }}
          <span
            v-if="isActive(link.to)"
            class="absolute left-0 right-0 -bottom-[6px] h-0.5 bg-moss"
          ></span>
        </router-link>
        <AppButton to="/quote" small :on-dark="isTransparent">Get a quote</AppButton>
      </div>

      <!-- Mobile hamburger button -->
      <button
        class="md:hidden flex flex-col justify-center items-center w-10 h-10 gap-[5px]"
        :class="isTransparent ? 'text-paper' : 'text-ink'"
        @click="mobileOpen = !mobileOpen"
        aria-label="Toggle menu"
        :aria-expanded="mobileOpen"
      >
        <span
          class="block w-6 h-0.5 bg-current origin-center"
          :class="mobileOpen ? 'translate-y-[7px] rotate-45' : ''"
        ></span>
        <span class="block w-6 h-0.5 bg-current" :class="mobileOpen ? 'opacity-0' : ''"></span>
        <span
          class="block w-6 h-0.5 bg-current origin-center"
          :class="mobileOpen ? '-translate-y-[7px] -rotate-45' : ''"
        ></span>
      </button>
    </nav>

    <!-- Mobile panel -->
    <div
      v-show="mobileOpen"
      class="md:hidden absolute top-full left-0 right-0 bg-white border-b border-line-soft"
    >
      <div class="w-full max-w-screen-xl mx-auto px-6 pb-6 flex flex-col">
        <router-link
          v-for="link in navLinks"
          :key="link.to"
          :to="link.to"
          class="py-4 text-[15px] font-medium border-b border-line-soft"
          :class="isActive(link.to) ? 'text-pine' : 'text-ink'"
          @click="mobileOpen = false"
        >
          {{ link.label }}
        </router-link>
        <AppButton to="/quote" class="mt-6 w-full" @click="mobileOpen = false">Get a quote</AppButton>
      </div>
    </div>
  </header>
</template>

<script setup lang="ts">
import { ref, computed, watch, onMounted, onUnmounted } from 'vue'
import { useRoute } from 'vue-router'
import AppButton from './AppButton.vue'

const route = useRoute()
const isHome = computed(() => route.name === 'Home')
const mobileOpen = ref(false)

// Presentation only: scroll state for the transparent home header
const scrolled = ref(false)
const onScroll = () => {
  scrolled.value = window.scrollY > 24
}
onMounted(() => {
  onScroll()
  window.addEventListener('scroll', onScroll, { passive: true })
})
onUnmounted(() => window.removeEventListener('scroll', onScroll))

// Transparent only on the home page, at the top of the page, with the mobile menu closed
const isTransparent = computed(() => isHome.value && !scrolled.value && !mobileOpen.value)

const logoSrc = computed(() => (isTransparent.value ? '/logoWhite.svg' : '/logo.svg'))

// Close mobile menu on route change
watch(() => route.path, () => { mobileOpen.value = false })

const navLinks = [
  { to: '/',         label: 'Home'     },
  { to: '/products', label: 'Products' },
  { to: '/about',    label: 'About'    },
  { to: '/blog',     label: 'Blog'     },
]

const isActive = (to: string) =>
  to === '/' ? route.path === '/' : route.path === to || route.path.startsWith(to + '/')
</script>
