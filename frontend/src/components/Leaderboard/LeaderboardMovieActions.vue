<script setup lang="ts">
import { computed } from "vue";
import BaseIcon from "@/components/BaseIcon/BaseIcon.vue";

const props = defineProps<{
  membership: "checking" | "missing" | "adding" | "added" | "error";
  loading: boolean;
  addFailed: boolean;
  removing: boolean;
}>();
const emit = defineEmits<{
  add: [];
  remove: [];
  retry: [];
  details: [];
  collection: [];
}>();
const busy = computed(
  () =>
    props.loading ||
    props.removing ||
    props.membership === "checking" ||
    props.membership === "adding"
);
const failed = computed(() => props.membership === "error" || props.addFailed);
const feedback = computed(() => {
  if (props.loading) return "";
  if (props.addFailed) return "Не удалось добавить в коллекцию";
  switch (props.membership) {
    case "checking":
      return "Проверяем коллекцию";
    case "added":
      return "Уже в вашей коллекции";
    case "adding":
      return "Добавляем произведение";
    case "error":
      return "Не удалось проверить коллекцию";
    default:
      return "";
  }
});
</script>

<template>
  <div class="actions">
    <div
      v-if="feedback"
      class="feedback"
      :class="{ failed, added: membership === 'added' }"
      :role="failed ? 'alert' : 'status'"
    >
      <BaseIcon
        :name="
          failed
            ? 'ph:warning-circle'
            : membership === 'added'
            ? 'ph:check-circle'
            : 'ph:circle-dashed'
        "
        :width="18"
        :height="18"
        :class="{ spin: membership === 'checking' || membership === 'adding' }"
      />
      <span>{{ feedback }}</span>
      <button
        v-if="membership === 'added'"
        type="button"
        class="link remove"
        :disabled="busy"
        @click="emit('remove')"
      >
        Убрать
      </button>
    </div>
    <button
      class="link details"
      type="button"
      :disabled="busy"
      @click="emit('details')"
    >
      Подробнее
    </button>
    <button v-if="loading" class="action" disabled type="button">
      Загружаем карточку…
    </button>
    <button
      v-else-if="membership === 'error'"
      class="action"
      type="button"
      @click="emit('retry')"
    >
      Повторить проверку
    </button>
    <button
      v-else-if="membership === 'added'"
      class="action dark"
      type="button"
      :disabled="busy"
      @click="emit('collection')"
    >
      Открыть коллекцию
    </button>
    <button
      v-else
      type="button"
      class="action"
      :disabled="busy"
      @click="emit('add')"
    >
      <BaseIcon
        :name="addFailed ? 'ph:arrow-clockwise' : 'ph:plus'"
        :width="18"
        :height="18"
      />
      {{ addFailed ? "Попробовать снова" : "Добавить в мою коллекцию" }}
    </button>
  </div>
</template>

<style scoped lang="scss">
@use "@/styles/media" as *;

.actions,
.feedback,
button {
  display: flex;
  align-items: center;
  gap: 8px;
}
.actions {
  width: 100%;
  flex-wrap: wrap;
  justify-content: space-between;
}
button {
  color: inherit;
  border: none;
  border-radius: 999px;
  min-height: 40px;
  justify-content: center;
  cursor: pointer;
  background: transparent;
  font: 500 14px/1.4 var(--fv-font-ui);
}
button:disabled {
  opacity: 0.55;
  cursor: default;
}
.link {
  padding: 0;
  color: var(--fv-color-link);
}
.feedback {
  width: 100%;
  color: var(--fv-color-text-secondary);
  font-size: 15px;
  font-weight: 500;
  min-height: 32px;
  overflow-wrap: anywhere;
}
.feedback svg {
  flex: none;
  position: relative;
  bottom: 0.055em;
}
.feedback.failed {
  color: color-mix(
    in srgb,
    var(--fv-color-negative) 65%,
    var(--fv-color-text-primary)
  );
}
.feedback.added {
  color: color-mix(
    in srgb,
    var(--fv-color-positive) 55%,
    var(--fv-color-text-primary)
  );
}
.remove {
  margin-left: auto;
}
.action {
  background: var(--fv-color-brand-button);
  color: white;
  min-height: var(--preview-action);
  max-width: 100%;
  min-width: 0;
  width: 278px;
  padding: 0 12px;
}
.action.dark {
  background: var(--fv-color-bg-inverted);
  color: var(--fv-color-text-inverted);
}
@keyframes rotate {
  to {
    transform: rotate(360deg);
  }
}
.spin {
  animation: rotate 1.25s linear infinite;
}
@include mediaReducedMotion {
  .spin {
    animation: none;
  }
}
@include mediaMax($tablet - 0.02px) {
  .feedback {
    font-size: 14px;
  }
  .feedback:not(.added) svg {
    bottom: 0;
  }
  .action {
    width: 100%;
  }
  .details {
    order: 1;
    margin: auto;
    min-height: 32px;
  }
}
</style>
