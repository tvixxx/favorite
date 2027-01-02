<script setup lang="ts">
import { shallowRef } from "vue";
import BaseIcon from "@/components/BaseIcon/BaseIcon.vue";
import BaseModal from "@/components/BaseModal/BaseModal.vue";
import ProtectedImage from "./ProtectedImage.vue";

defineProps<{
  assetId: string;
  filename: string;
  byteSize?: number;
  disabled?: boolean;
}>();

defineEmits<{ remove: [] }>();

const open = shallowRef(false);
</script>

<template>
  <div class="feedback-attachment">
    <ProtectedImage class="thumbnail" :asset-id="assetId" thumbnail />
    <button
      type="button"
      class="open"
      aria-label="Открыть скриншот"
      :disabled="disabled"
      @click="open = true"
    >
      <strong>{{ filename || "Скриншот" }}</strong>
      <span
        >Открыть<template v-if="byteSize"
          >, {{ Math.max(1, Math.round(byteSize / 1024)) }} КБ</template
        ></span
      >
    </button>
    <button
      type="button"
      aria-label="Убрать изображение"
      title="Убрать изображение"
      class="remove"
      :disabled="disabled"
      @click="$emit('remove')"
    >
      <BaseIcon name="ph:trash" :width="19" :height="19" />
    </button>
    <BaseModal
      v-if="open"
      v-model="open"
      class="feedback-screenshot-dialog"
      hide-footer
    >
      <template #title>Скриншот</template>
      <template #body>
        <ProtectedImage class="full" :asset-id="assetId" />
      </template>
    </BaseModal>
  </div>
</template>

<style scoped lang="scss">
.feedback-attachment {
  display: flex;
  align-items: center;
  gap: 12px;
  position: relative;
  min-width: 0;
  padding: 10px 12px;
  background: var(--fv-color-bg-secondary);
  border-radius: var(--fv-radius-md);
}
.thumbnail {
  flex: none;
  width: 62px;
  border-radius: 9px;
  background: var(--fv-color-bg-primary);
  font-size: 12px;
  :deep(img) {
    width: 100%;
    height: 70px;
  }
  :deep([role="status"]) {
    min-height: 70px;
    span {
      display: none;
    }
  }
  :deep([role="alert"]) {
    position: relative;
    z-index: 1;
  }
  :deep([role="alert"] p) {
    display: none;
  }
  :deep([role="alert"] button) {
    width: 100%;
    font-size: 12px;
  }
}
.open {
  display: grid;
  min-width: 0;
  flex: 1;
  gap: 4px;
  justify-content: start;
  text-align: left;
  color: var(--fv-color-text-primary);
  font: 500 14px/1.3 var(--fv-font-ui);
  overflow-wrap: anywhere;
  &::after {
    content: "";
    position: absolute;
    inset: 0 calc(var(--account-target) + 10px) 0 0;
  }
  span {
    color: var(--account-link);
    font-size: 13px;
    font-weight: 400;
  }
}
.remove {
  width: var(--account-target);
  flex: none;
  color: var(--account-muted);
  background: var(--fv-color-bg-primary);
}
.full {
  :deep(img) {
    max-height: 62dvh;
  }
  :deep(a) {
    display: flex;
    align-items: center;
    min-height: 44px;
    justify-content: center;
  }
}
</style>
