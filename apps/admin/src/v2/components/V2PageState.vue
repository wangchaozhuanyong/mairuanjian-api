<template>
  <section
    class="v2-page-state"
    :class="`v2-page-state--${state}`"
    :aria-busy="state === 'loading'"
  >
    <el-skeleton v-if="state === 'loading'" :rows="6" animated />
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
