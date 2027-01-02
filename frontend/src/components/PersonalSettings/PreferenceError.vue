<script setup lang="ts">
import BaseIcon from "@/components/BaseIcon/BaseIcon.vue";

defineEmits<{ retry: []; cancel: [] }>();
</script>

<template>
  <div class="preference-error" role="alert">
    <BaseIcon name="ph:cloud-warning" />
    <div>
      <strong>Не удалось сохранить</strong>
      <p>Оставили прежнее значение.</p>
      <div class="actions">
        <button type="button" class="text-link" @click="$emit('retry')">
          <BaseIcon name="ph:arrow-clockwise" :width="18" :height="18" />
          Повторить
        </button>
        <button type="button" class="text-link" @click="$emit('cancel')">
          Отмена
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.preference-error {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 12px 14px;
  margin: 8px 0;
  border-radius: var(--fv-radius-md);
  background: var(--fv-color-negative-soft);
  font-size: 14px;
  scroll-margin-block: 84px;
  > svg {
    color: var(--account-danger);
  }
  p,
  button:last-child {
    color: var(--account-muted);
  }
}
.actions {
  display: flex;
  gap: 20px;
  margin-top: 3px;
  flex-wrap: wrap;
}
</style>
