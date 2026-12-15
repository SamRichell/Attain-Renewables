<template>
  <p
    class="inline-flex items-center gap-3 font-mono text-xs uppercase tracking-[0.12em]"
    :class="dark ? 'text-paper/70' : 'text-moss-700'"
  >
    <span class="w-6 h-px bg-moss shrink-0"></span>
    <slot />
  </p>
</template>

<script setup lang="ts">
defineProps<{ dark?: boolean }>()
</script>
