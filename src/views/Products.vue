<template>
  <div>
    <!-- Page header -->
    <section class="bg-paper py-16">
      <div class="w-full max-w-screen-xl mx-auto px-6">
        <Eyebrow>Products</Eyebrow>
        <h1 class="mt-4 text-4xl md:text-5xl font-semibold tracking-[-0.02em]">Products</h1>
        <p class="mt-4 max-w-2xl text-muted">Renewable energy equipment sourced direct from manufacturers, supplied to UK businesses.</p>
      </div>
    </section>

    <section class="py-16 md:py-20">
      <div class="w-full max-w-screen-xl mx-auto px-6">
        <!-- Category filter tabs -->
        <div class="flex flex-wrap gap-x-8 gap-y-2 mb-12 border-b border-line-soft">
          <button
            v-for="cat in categories"
            :key="cat"
            @click="selectCategory(cat)"
            class="pb-3 -mb-px text-[15px] font-medium border-b-2 transition-colors duration-150"
            :class="selectedCategory === cat
              ? 'border-pine text-ink'
              : 'border-transparent text-muted hover:text-ink'"
          >
            {{ cat }}
          </button>
        </div>

        <!-- Product grid -->
        <div class="grid md:grid-cols-2 lg:grid-cols-3 gap-8">
          <article
            v-for="product in paginatedProducts"
            :key="product.id"
            class="border border-line-soft flex flex-col bg-white"
          >
            <img
              v-if="product.image"
              :src="product.image"
              :alt="product.name"
              class="w-full aspect-[4/3] object-cover"
            />
            <div v-else class="relative aspect-[4/3] bg-paper overflow-hidden" aria-hidden="true">
              <span class="absolute top-4 left-4 font-mono text-xs uppercase tracking-[0.12em] text-muted">{{ product.category }}</span>
              <img src="/logo.svg" alt="" class="absolute inset-0 m-auto h-10 w-auto opacity-35" />
            </div>
            <div class="p-6 flex flex-col flex-1">
              <p class="font-mono text-xs uppercase tracking-[0.12em] text-moss-700">{{ product.category }}</p>
              <h3 class="mt-2 text-xl font-semibold">{{ product.name }}</h3>
              <p class="mt-2 text-muted flex-1">{{ product.description }}</p>
              <div class="mt-6">
                <AppButton to="/quote" variant="secondary" small>Enquire</AppButton>
              </div>
            </div>
          </article>
        </div>

        <!-- Empty state -->
        <div v-if="filteredProducts.length === 0" class="py-20 text-muted">
          <p class="text-xl">No products found in this category.</p>
        </div>

        <!-- Pagination -->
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
            :class="page === currentPage
              ? 'bg-pine text-paper border-pine'
              : 'border-line text-ink hover:border-ink'"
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
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue'
import productsData from '../data/products.json'
import AppButton from '../components/AppButton.vue'
import Eyebrow from '../components/Eyebrow.vue'
 
const PRODUCTS_PER_PAGE = 6
 
const allProducts      = productsData
const currentPage      = ref(1)
const selectedCategory = ref('All')
 
// Build category list dynamically from the data so adding a new category
// to products.json automatically appears in the filter tabs.
const categories = computed(() => {
  const unique = new Set(allProducts.map(p => p.category))
  return ['All', ...Array.from(unique)]
})
 
const filteredProducts = computed(() =>
  selectedCategory.value === 'All'
    ? allProducts
    : allProducts.filter(p => p.category === selectedCategory.value)
)
 
const totalPages = computed(() =>
  Math.max(1, Math.ceil(filteredProducts.value.length / PRODUCTS_PER_PAGE))
)
 
const paginatedProducts = computed(() => {
  const start = (currentPage.value - 1) * PRODUCTS_PER_PAGE
  return filteredProducts.value.slice(start, start + PRODUCTS_PER_PAGE)
})
 
function selectCategory(cat: string) {
  selectedCategory.value = cat
  currentPage.value      = 1
}
 
function goToPage(page: number) {
  if (page < 1 || page > totalPages.value) return
  currentPage.value = page
  window.scrollTo({ top: 0, behavior: 'smooth' })
}
</script>