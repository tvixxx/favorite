<script setup lang="ts">
import AppBackButton from "@/components/AppBackButton/AppBackButton.vue";
import BaseIcon from "@/components/BaseIcon/BaseIcon.vue";
import SkeletonBar from "@/components/Skeleton/SkeletonBar.vue";
import { loadCalendar } from "@/components/DeferredDatePicker";
import { useModuleIntent } from "@/composable/useModuleIntent";

defineProps<{
  manual?: boolean;
  compact?: boolean;
  loading?: boolean;
  offline?: boolean;
  disabled?: boolean;
}>();

const emit = defineEmits<{ change: [mode: "manual" | "search"] }>();
const calendarIntent = useModuleIntent(loadCalendar);
</script>
<template>
  <AppBackButton
    v-if="!compact"
    class="cm-back"
    :fallback="{ path: '/library' }"
  />
  <div
    class="cm-heading"
    :class="{ 'cm-heading--compact': compact, 'cm-heading--manual': manual }"
  >
    <h1 v-if="!compact" tabindex="-1">Добавить в коллекцию</h1>
    <div v-if="loading" class="cm-modes" aria-hidden="true">
      <SkeletonBar width="116px" height="var(--cm-action)" radius="999px" />
      <SkeletonBar width="108px" height="var(--cm-action)" radius="999px" />
    </div>
    <div
      v-else-if="!offline"
      class="cm-modes"
      role="group"
      aria-label="Способ добавления"
    >
      <button
        type="button"
        class="cm-button"
        :aria-pressed="!manual"
        :disabled="disabled"
        @click="emit('change', 'search')"
      >
        <BaseIcon
          name="ph:magnifying-glass"
          :width="18"
          :height="18"
          aria-hidden="true"
        />TheTVDB
      </button>
      <button
        type="button"
        class="cm-button"
        :aria-pressed="manual"
        :disabled="disabled"
        @focus="calendarIntent.prepare"
        @pointerenter="calendarIntent.hover"
        @pointerleave="calendarIntent.cancel"
        @click="emit('change', 'manual')"
      >
        <BaseIcon
          name="ph:pencil-simple"
          :width="18"
          :height="18"
          aria-hidden="true"
        />Вручную
      </button>
    </div>
  </div>
</template>
<style scoped lang="scss">
@use "@/styles/media" as *;
.cm-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px 20px;
  padding: var(--cm-head-pad) var(--cm-head-x) 0;
  background: var(--fv-color-bg-primary);
  border-radius: var(--cm-radius) var(--cm-radius) 0 0;
  h1 {
    margin: 0;
    font: 700 clamp(26px, 3vw, 36px) / 1.12 var(--fv-font-display);
    letter-spacing: -0.04em;
    text-wrap: balance;
    outline: none;
  }
  &--manual,
  &--compact {
    background: none;
    padding: 0;
    margin-bottom: 18px;
  }
  &--compact {
    margin-bottom: 12px;
  }
  @include mediaMax(580px) {
    h1 {
      font-size: clamp(21px, 5.75vw, 28px);
    }
  }
}
.cm-modes {
  display: flex;
  align-items: center;
  gap: 4px;
  button {
    background: transparent;
    color: var(--fv-color-text-secondary);
    border-color: transparent;
  }
  button[aria-pressed="true"] {
    color: var(--fv-color-text-inverted);
    background: var(--fv-color-bg-inverted);
  }
  @include mediaMax(767.98px) {
    button {
      padding-inline: 10px;
      gap: 6px;
    }
  }
}
@include mediaMin(921px) {
  .cm-heading--compact {
    position: absolute;
    right: 18px;
    top: 18px;
    z-index: 1;
    button {
      background: #12131999;
      color: #fff;
      border-color: #fff5;
    }
    button[aria-pressed="true"] {
      background: white;
      color: #1d2023;
    }
  }
}
</style>
