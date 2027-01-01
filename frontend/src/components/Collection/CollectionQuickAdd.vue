<script setup lang="ts">
import { shallowRef, watch } from "vue";
import BaseIcon from "@/components/BaseIcon/BaseIcon.vue";
import QuickAddPanel from "./QuickAddPanel.vue";

const props = defineProps<{
  userId: string;
  enabled: boolean;
  watchTonightEnabled: boolean;
}>();
const emit = defineEmits<{ watchTonight: [] }>();

const isQuickAddPanelOpen = shallowRef(false);

watch(
  () => props.enabled,
  (enabled) => {
    if (!enabled) isQuickAddPanelOpen.value = false;
  }
);
</script>
<template>
  <div v-if="enabled || watchTonightEnabled" class="quick-add-fab">
    <QuickAddPanel
      v-if="enabled"
      v-model="isQuickAddPanelOpen"
      :user-id="userId"
    />
    <div
      class="quick-add-fab__actions"
      role="group"
      aria-label="Быстрые действия с коллекцией"
    >
      <button
        v-if="watchTonightEnabled"
        type="button"
        class="quick-add-fab__watch-tonight"
        aria-label="Что посмотреть сегодня?"
        @click.stop="
          isQuickAddPanelOpen = false;
          emit('watchTonight');
        "
      >
        <BaseIcon name="ph:shuffle" :width="20" :height="20" />
        <span class="quick-add-fab__watch-label">Что посмотреть?</span>
        <span class="quick-add-fab__watch-label-mobile">Подбор</span>
      </button>
      <button
        v-if="enabled"
        data-tour="tour-quick-add"
        type="button"
        class="quick-add-fab__button"
        aria-label="Быстрый ввод"
        :aria-expanded="isQuickAddPanelOpen"
        aria-haspopup="dialog"
        @click.stop="isQuickAddPanelOpen = !isQuickAddPanelOpen"
      >
        <BaseIcon
          :name="isQuickAddPanelOpen ? 'ph:x' : 'ph:magnifying-glass'"
          :width="18"
          :height="18"
        />
        <span class="quick-add-fab__button-text">Из каталога</span>
      </button>
    </div>
  </div>
</template>

<style scoped lang="scss">
@use "@/styles/media" as *;

.quick-add-fab {
  position: fixed;
  right: 1.25rem;
  bottom: 1.25rem;
  z-index: 1000;
  display: grid;
  gap: 0.7rem;
  justify-items: end;

  &__actions {
    display: flex;
    align-items: center;
    gap: var(--fv-space-12);
  }

  &__watch-tonight {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: var(--fv-space-8);
    min-height: 40px;
    padding: 0 16px;
    border: 1px solid var(--fv-color-border);
    border-radius: 999px;
    background: var(--fv-color-bg-primary);
    color: var(--fv-color-text-primary);
    box-shadow: var(--fv-shadow-card);
    font: inherit;
    font-size: var(--fv-text-p4-size);
    font-weight: var(--fv-weight-medium);
    cursor: pointer;

    &:hover {
      background: var(--fv-color-bg-secondary);
    }
  }

  &__watch-label-mobile {
    display: none;
  }

  &__watch-tonight:focus-visible,
  &__button:focus-visible {
    outline: 2px solid var(--fv-color-accent);
    outline-offset: 3px;
  }

  &__button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    border: 0;
    background: var(--fv-color-brand-button);
    color: white;
    border-radius: 999px;
    min-height: 40px;
    padding: 6px 15px;
    font: 500 14px/20px var(--fv-font-ui);
    cursor: pointer;
    box-shadow: var(--fv-shadow-card);
    @include mediaHover {
      &:hover {
        filter: brightness(0.93);
      }
    }
    &:active {
      filter: brightness(0.88);
    }
  }
  @include mediaMax($tablet - 0.02px) {
    right: 0.85rem;
    bottom: calc(
      var(--fv-mobile-tabbar-height) + env(safe-area-inset-bottom, 0px) +
        0.85rem
    );

    &__button,
    &__watch-tonight {
      min-height: 44px;
      padding: 0.55rem 0.8rem;
    }

    &__watch-label {
      display: none;
    }

    &__watch-label-mobile {
      display: inline;
    }
  }
}
</style>
