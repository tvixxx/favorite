<script setup lang="ts">
import { Button as AButton, Switch as ASwitch } from "ant-design-vue";
import type { WatchStatus } from "@/stores";
import WatchStatusSelect from "@/components/WatchStatusSelect/WatchStatusSelect.vue";
import BaseIcon from "@/components/BaseIcon/BaseIcon.vue";

defineProps<{ busy: boolean; disabled?: boolean; error?: string }>();

const emit = defineEmits<{ cancel: [] }>();
const status = defineModel<WatchStatus>("status", { required: true });
const later = defineModel<boolean>("later", { required: true });
</script>

<template>
  <aside class="cm-card cm-side">
    <slot name="preview" />
    <h2 class="cm-title">
      <BaseIcon name="ph:bookmarks-simple" aria-hidden="true" />Моя коллекция
    </h2>
    <div class="cm-field">
      <span>Статус просмотра</span>
      <WatchStatusSelect v-model="status" compact :disabled="busy" />
    </div>
    <slot />
    <label class="cm-later"
      ><BaseIcon name="ph:clock" :width="18" :height="18" aria-hidden="true" />
      Смотреть позже
      <ASwitch
        v-model:checked="later"
        :disabled="busy"
        aria-label="Смотреть позже"
      />
    </label>
    <div class="cm-footer">
      <p v-if="error" role="alert" class="cm-error">{{ error }}</p>
      <div class="cm-footer__actions">
        <button
          type="button"
          class="cm-button cm-footer__cancel"
          :disabled="busy"
          @click="emit('cancel')"
        >
          Отмена
        </button>
        <AButton
          html-type="submit"
          class="cm-button cm-button--primary cm-footer__submit"
          type="primary"
          :disabled="disabled || busy"
          :loading="busy"
        >
          <BaseIcon
            v-if="!busy"
            name="ph:plus"
            :width="18"
            :height="18"
            aria-hidden="true"
          />
          {{ busy ? "Добавляем…" : "Добавить" }}
        </AButton>
      </div>
    </div>
  </aside>
</template>

<style scoped lang="scss">
@use "@/styles/media" as *;
@use "@/styles/movie-form" as *;
.cm-side {
  --detail-action-height: var(--cm-action);
  display: flex;
  flex-direction: column;
  gap: 20px;
  @include mediaMin(768px) {
    position: sticky;
    top: calc(var(--fv-topbar-height) + 16px);
  }
  @include mediaMaxHeight(680px) {
    position: static;
  }
  :deep(.wss__trigger) {
    width: 100%;
    background: var(--fv-color-bg-secondary);
    border-radius: var(--fv-radius-sm);
    border-color: transparent;
  }
  :deep(.wss__value) {
    text-align: left;
    flex: 1;
  }
  :deep(.wss__menu) {
    max-height: 180px;
    overflow: auto;
    z-index: 45;
  }
  @include mediaMax(767.98px) {
    :deep(.wss__menu) {
      bottom: calc(100% + 6px);
      top: auto;
    }
  }
}
.cm-later {
  display: flex;
  align-items: center;
  gap: 9px;
  min-height: var(--cm-action);
  font: 500 14px/20px var(--fv-font-ui);
  cursor: pointer;
  :deep(.ant-switch) {
    margin-left: auto;
  }
}
.cm-footer {
  @include movieFormFooter;
}
</style>
