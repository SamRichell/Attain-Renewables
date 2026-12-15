<template>
  <section class="bg-paper py-16 md:py-24">
    <div class="w-full max-w-screen-xl mx-auto px-6">
      <Eyebrow>404</Eyebrow>
      <h1 class="mt-4 text-4xl md:text-5xl font-semibold tracking-[-0.02em]">Page not found</h1>
      <p class="mt-4 max-w-xl text-muted">The page you are looking for does not exist or has moved.</p>
      <div class="mt-8 flex flex-wrap gap-3">
        <AppButton to="/">Back to home</AppButton>
        <AppButton to="/products" variant="secondary">View products</AppButton>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import AppButton from '../components/AppButton.vue'
import Eyebrow from '../components/Eyebrow.vue'
</script>
