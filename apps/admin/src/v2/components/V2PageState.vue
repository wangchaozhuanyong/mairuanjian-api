<template>
  <section
    class="v2-page-state"
    :class="`v2-page-state--${state}`"
    :aria-busy="state === 'loading'"
  >
    <div v-if="state === 'loading'" class="v2-page-state__skeleton" aria-hidden="true">
      <span class="v2-page-state__skeleton-title" />
      <span v-for="index in 6" :key="index" />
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
