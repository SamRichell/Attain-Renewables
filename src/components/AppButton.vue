<template>
  <component
    :is="to ? RouterLink : href ? 'a' : 'button'"
    v-bind="to ? { to } : href ? { href } : { type: 'button' }"
    :class="[base, sizeClass, variantClass]"
  >
    <slot />
  </component>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink } from 'vue-router'

const props = withDefaults(
  defineProps<{
    to?: string
    href?: string
    variant?: 'primary' | 'secondary'
    onDark?: boolean
    small?: boolean
  }>(),
  { variant: 'primary', onDark: false, small: false }
)

const base =
  'inline-flex items-center justify-center gap-2 px-5 rounded-sm font-medium whitespace-nowrap transition-colors duration-150'

const sizeClass = computed(() => (props.small ? 'h-10 text-[15px]' : 'h-11'))

const variantClass = computed(() => {
  if (props.variant === 'primary') {
    return props.onDark
      ? 'bg-paper text-pine hover:bg-white'
      : 'bg-pine text-paper hover:bg-pine-700'
  }
  return props.onDark
    ? 'border border-paper/40 text-paper hover:border-paper'
    : 'border border-ink/25 text-ink hover:border-ink'
})
</script>
