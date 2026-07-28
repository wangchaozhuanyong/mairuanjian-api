<template>
  <section
    class="v2-page-state"
    :class="`v2-page-state--${state}`"
    :aria-busy="state === 'loading'"
  >
    <div v-if="state === 'loading'" class="v2-page-state__skeleton" aria-hidden="true">
      <div class="v2-page-state__skeleton-toolbar">
        <span class="v2-page-state__skeleton-search" />
        <span v-for="index in 3" :key="`filter-${index}`" />
        <span class="v2-page-state__skeleton-action" />
      </div>
      <div class="v2-page-state__skeleton-table">
        <span class="v2-page-state__skeleton-head" />
        <span v-for="index in 8" :key="`row-${index}`" />
      </div>
    </div>
    <template v-else>
      <strong>{{ title }}</strong>
      <span v-if="message">{{ message }}</span>
      <slot />
    </template>
  </section>
</template>

<script setup lang="ts">
defineProps<{
  state: 'loading' | 'empty' | 'error' | 'forbidden';
  title: string;
  message?: string;
}>();
</script>
