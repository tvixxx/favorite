<script setup lang="ts">
import { computed } from "vue";
import BaseModal from "@/components/BaseModal/BaseModal.vue";
import { useDateTime } from "@/composable/useDateTime";
import { safeNotificationActions } from "./notification-actions";
import type { NotificationEvent } from "./center.types";

const props = defineProps<{
  item: NotificationEvent | null;
  confirmation: { subject: string; count: number } | null;
  error: string;
  saving: boolean;
}>();

defineEmits<{
  close: [];
  confirm: [];
  retry: [];
  navigate: [item: NotificationEvent, path: string];
  update: [item: NotificationEvent];
}>();

const { formatInstant } = useDateTime();
const actions = computed(() => safeNotificationActions(props.item?.actions));
const title = computed(() => {
  if (props.error) return "Не удалось сохранить прочтение";
  if (props.confirmation) return "Отметить прочитанным?";

  return props.item?.title || "Полный текст";
});
</script>
<template>
  <BaseModal
    :model-value="!!(item || confirmation || error)"
    class="notification-dialog"
    @update:model-value="!$event && $emit('close')"
  >
    <template #title>{{ title }}</template>
    <template #body>
      <div class="content">
        <p v-if="error" role="alert">{{ error }}</p>
        <template v-else-if="confirmation">
          <strong>{{ confirmation.subject }}</strong>
          <p>
            Непрочитанных событий — {{ confirmation.count }}. Учитываются все
            страницы, в том числе события, скрытые фильтрами.
          </p>
        </template>
        <template v-else-if="item">
          <time :datetime="item.createdAt">{{
            formatInstant(item.createdAt)
          }}</time>
          <p>{{ item.body }}</p>
        </template>
      </div>
    </template>
    <template #footer>
      <div class="buttons">
        <button type="button" class="cancel" @click="$emit('close')">
          {{ item && !error ? "Закрыть" : "Отмена" }}
        </button>
        <button
          v-if="error"
          type="button"
          class="primary"
          :disabled="saving"
          @click="$emit('retry')"
        >
          Повторить
        </button>
        <button
          v-else-if="confirmation"
          type="button"
          class="primary"
          :disabled="saving"
          @click="$emit('confirm')"
        >
          Прочитать {{ confirmation.count }}
        </button>
        <template v-else-if="item">
          <button
            v-for="action in actions"
            :key="action.path"
            type="button"
            :disabled="saving"
            @click="item && $emit('navigate', item, action.path)"
          >
            {{ action.label }}
          </button>
          <button
            v-if="item.category === 'RELEASE'"
            type="button"
            :disabled="saving"
            @click="$emit('update', item)"
          >
            Проверить обновление
          </button>
        </template>
      </div>
    </template>
  </BaseModal>
</template>
<style scoped lang="scss">
@use "@/styles/media" as *;

@include mediaMaxHeight(480px) {
  :global(.notification-dialog .modal__header-text) {
    font-size: 16px;
    line-height: 20px;
    -webkit-line-clamp: 2;
  }
}

.content {
  display: grid;
  gap: 12px;
  padding: 12px 0 20px;
  font: 400 15px/1.5 var(--fv-font-ui);
  color: var(--fv-color-text-primary);
  overflow-wrap: anywhere;
}
.content p {
  margin: 0;
  white-space: pre-wrap;
}
time {
  font-size: 13px;
  color: var(--fv-color-text-secondary);
}
.buttons {
  display: flex;
  justify-content: flex-end;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  width: 100%;
  max-height: 40dvh;
  overflow: auto;
}
button {
  color: var(--fv-color-text-primary);
  background: var(--fv-color-bg-primary);
  font: 500 14px/20px var(--fv-font-ui);
  min-height: 40px;
  padding: 6px 14px;
  cursor: pointer;
  border: 1px solid var(--fv-color-border);
  border-radius: 24px;
  min-width: 0;
  overflow-wrap: anywhere;
}
button:disabled {
  opacity: 0.55;
  cursor: default;
}
button:focus-visible {
  outline: 2px solid var(--fv-color-accent);
  outline-offset: -3px;
}
.primary {
  color: white;
  background: var(--fv-color-brand-button);
  border-color: transparent;
}
@include mediaHover {
  button:hover:not(:disabled) {
    filter: brightness(0.93);
  }
}
@include mediaMax(767.98px) {
  button {
    min-height: 44px;
    flex: auto;
  }
}
</style>
