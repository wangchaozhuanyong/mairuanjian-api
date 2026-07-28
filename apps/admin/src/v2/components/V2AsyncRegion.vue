<template>
  <section class="v2-async-region" :class="`v2-async-region--${variant}`" :aria-busy="isBusy">
    <V2PageState
      v-if="forbidden"
      state="forbidden"
      :title="forbiddenTitle"
      :message="forbiddenMessage"
    />

    <V2PageState v-else-if="!resolved && !error" state="loading" :title="loadingTitle" />

    <V2PageState v-else-if="!resolved && error" state="error" :title="errorTitle" :message="error">
      <AppButton variant="primary" @click="$emit('retry')">重新加载</AppButton>
    </V2PageState>

    <template v-else>
      <div v-if="error" class="v2-async-region__refresh-error" role="alert">
        <strong>更新失败</strong>
        <span>{{ error }}</span>
        <AppButton size="small" variant="soft" @click="$emit('retry')">重试</AppButton>
      </div>

      <V2PageState v-if="empty" state="empty" :title="emptyTitle" :message="emptyMessage">
        <slot name="empty-action" />
      </V2PageState>

      <div v-else class="v2-async-region__content">
        <slot />
      </div>

      <div
        v-if="showRefreshOverlay"
        class="v2-async-region__overlay"
        role="status"
        aria-live="polite"
      >
        <span class="v2-async-region__spinner" aria-hidden="true" />
        <strong>{{ refreshingTitle }}</strong>
        <span>当前内容已保留，数据返回后会自动更新。</span>
      </div>
    </template>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import AppButton from '@/components/ui/AppButton.vue';
import V2PageState from '@/v2/components/V2PageState.vue';

const REFRESH_FEEDBACK_DELAY_MS = 120;

const props = withDefaults(
  defineProps<{
    loading: boolean;
    resolved: boolean;
    empty?: boolean;
    error?: string;
    forbidden?: boolean;
    variant?: 'page' | 'section';
    loadingTitle: string;
    refreshingTitle?: string;
    emptyTitle?: string;
    emptyMessage?: string;
    errorTitle?: string;
    forbiddenTitle?: string;
    forbiddenMessage?: string;
  }>(),
  {
    empty: false,
    error: '',
    forbidden: false,
    variant: 'page',
    refreshingTitle: '正在更新数据',
    emptyTitle: '暂无数据',
    emptyMessage: '当前条件下没有可显示的数据。',
    errorTitle: '数据加载失败',
    forbiddenTitle: '权限不足',
    forbiddenMessage: '当前账号没有访问该数据的权限。'
  }
);

defineEmits<{
  retry: [];
}>();

const showRefreshOverlay = ref(false);
const isBusy = computed(() => props.loading || (!props.resolved && !props.error));
let refreshTimer: ReturnType<typeof setTimeout> | undefined;

function clearRefreshTimer() {
  if (refreshTimer) {
    clearTimeout(refreshTimer);
    refreshTimer = undefined;
  }
  showRefreshOverlay.value = false;
}

watch(
  () => [props.loading, props.resolved] as const,
  ([loading, resolved]) => {
    clearRefreshTimer();
    if (!loading || !resolved) return;
    refreshTimer = setTimeout(() => {
      if (props.loading && props.resolved) showRefreshOverlay.value = true;
    }, REFRESH_FEEDBACK_DELAY_MS);
  },
  { immediate: true }
);

onBeforeUnmount(clearRefreshTimer);
</script>

<style scoped>
.v2-async-region {
  position: relative;
  min-width: 0;
}

.v2-async-region--page {
  min-height: 168px;
}

.v2-async-region--section {
  min-height: 120px;
}

.v2-async-region__content {
  min-width: 0;
}

.v2-async-region__refresh-error {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 12px;
  padding: 10px 12px;
  border: 1px solid var(--v3-red-border-soft);
  border-radius: 6px;
  background: var(--v3-red-soft);
  color: var(--v2-text-soft);
  font-size: 13px;
}

.v2-async-region__refresh-error strong {
  flex: 0 0 auto;
  color: var(--v2-danger);
}

.v2-async-region__refresh-error span {
  min-width: 0;
  flex: 1;
}

.v2-async-region__overlay {
  position: absolute;
  z-index: 6;
  top: 8px;
  right: 8px;
  display: flex;
  min-height: 34px;
  align-items: center;
  gap: 7px;
  padding: 7px 10px;
  border: 1px solid var(--v2-border);
  border-radius: 7px;
  background: color-mix(in srgb, var(--v2-surface) 96%, transparent);
  box-shadow: var(--v3-shadow-sm);
  color: var(--v2-text-soft);
  text-align: left;
}

.v2-async-region__overlay strong {
  color: var(--v2-text);
  font-size: 14px;
}

.v2-async-region__overlay > span:last-child {
  display: none;
}

.v2-async-region__spinner {
  width: 14px;
  height: 14px;
  border: 2px solid var(--v2-border);
  border-top-color: var(--v2-accent);
  border-radius: 50%;
  animation: v2-async-region-spin 700ms linear infinite;
}

@keyframes v2-async-region-spin {
  to {
    transform: rotate(360deg);
  }
}

@media (max-width: 720px) {
  .v2-async-region__refresh-error {
    align-items: flex-start;
    flex-wrap: wrap;
  }
}

@media (prefers-reduced-motion: reduce) {
  .v2-async-region__spinner {
    animation: none;
  }
}
</style>
