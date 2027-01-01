<script setup lang="ts">
import { useTemplateRef } from "vue";
import BaseIcon from "@/components/BaseIcon/BaseIcon.vue";

defineProps<{ label: string; placeholder: string }>();

const query = defineModel<string>({ required: true });
const input = useTemplateRef<HTMLInputElement>("input");

function clear(): void {
  query.value = "";
  input.value?.focus({ preventScroll: true });
}

function escape(event: KeyboardEvent): void {
  if (!query.value || event.isComposing) return;

  event.stopPropagation();
  clear();
}
</script>
<template>
  <div class="search">
    <BaseIcon name="ph:magnifying-glass" :width="18" :height="18" />
    <input
      ref="input"
      v-model="query"
      type="text"
      inputmode="search"
      autocomplete="off"
      maxlength="200"
      :placeholder="placeholder"
      :aria-label="label"
      @keydown.esc="escape"
    />
    <button
      v-if="query"
      type="button"
      aria-label="Очистить поиск"
      @click="clear"
    >
      <BaseIcon name="ph:x-circle" :width="18" :height="18" />
    </button>
  </div>
</template>
<style scoped lang="scss">
@use "@/styles/media" as *;
.search {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  flex: 1;
  padding-left: 12px;
  background: var(--fv-color-bg-secondary);
  color: var(--muted);
  border-radius: 15px;
  &:focus-within {
    box-shadow: 0 0 0 2px var(--fv-color-accent);
  }
  input {
    min-width: 0;
    flex: 1;
    border: 0;
    outline: none;
    padding: 0 6px 0 0;
    margin: 0;
    background: transparent;
    height: var(--target);
    color: var(--fv-color-text-primary);
    font: 400 14px/20px var(--fv-font-ui);
    &::placeholder {
      font-size: 14px;
      color: var(--muted);
      opacity: 1;
    }
  }
  button {
    width: var(--target);
    padding: 0;
  }
}
@include mediaMax(767.98px) {
  .search {
    padding-left: 9px;
    gap: 6px;
    input {
      font-size: 16px;
    }
    &:has(button) > :deep(svg) {
      display: none;
    }
  }
}
@include mediaMax(345px) {
  .search {
    gap: 4px;
  }
  .search input::placeholder {
    font-size: 13px;
  }
}
</style>
