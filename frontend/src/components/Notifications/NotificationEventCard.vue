<script setup lang="ts">
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
} from "vue";
import BaseIcon from "@/components/BaseIcon/BaseIcon.vue";
import { useDateTime } from "@/composable/useDateTime";
import { systemCategories, type NotificationEvent } from "./center.types";
import { safeNotificationActions } from "./notification-actions";

const props = defineProps<{
  item: NotificationEvent;
  disabled?: boolean;
  compact?: boolean;
}>();

defineEmits<{
  read: [item: NotificationEvent];
  update: [item: NotificationEvent];
  full: [item: NotificationEvent];
  navigate: [item: NotificationEvent, path: string];
}>();

const text = ref<HTMLElement | null>(null);
const truncated = ref(false);

const actions = computed(() => safeNotificationActions(props.item.actions));
const { dateKey, formatInstant } = useDateTime();
const kind = computed(() =>
  props.item.source === "system"
    ? systemCategories.find(
        (option) => option.id === (props.item.category ?? "NEWS")
      )
    : props.item.type === "CHAT_MESSAGE"
    ? { label: "Сообщение", icon: "ph:chat-circle" }
    : { label: "Дружба", icon: "ph:user-plus" }
);
const stamp = computed(() => {
  const value = props.item.createdAt;
  const time = formatInstant(value, { hour: "2-digit", minute: "2-digit" });
  const day = dateKey(value);
  const today = dateKey(new Date());

  if (!day || !today) return formatInstant(value);

  const days = (Date.parse(today) - Date.parse(day)) / 86400000;
  const label =
    days === 0
      ? "Сегодня"
      : days === 1
      ? "Вчера"
      : formatInstant(value, {
          day: "numeric",
          month: "short",
          year: today.slice(0, 4) !== day.slice(0, 4) ? "numeric" : undefined,
        });

  return label + " " + time;
});
let observer: ResizeObserver | undefined;

function measure(): void {
  truncated.value =
    !!text.value && text.value.scrollHeight > text.value.clientHeight + 1;
}

onMounted(() => {
  if (typeof ResizeObserver !== "undefined") {
    observer = new ResizeObserver(measure);
    if (text.value) observer.observe(text.value);
  }

  measure();
});

watch(
  [() => props.item.body, () => props.compact],
  () => void nextTick(measure)
);

onBeforeUnmount(() => observer?.disconnect());
</script>
<template>
  <article
    class="notification-event"
    :class="{ 'is-read': !!item.readAt, 'is-compact': compact }"
    :aria-label="item.readAt ? 'Прочитано' : 'Непрочитано'"
  >
    <button
      class="story"
      type="button"
      :disabled="disabled"
      @click="$emit('full', item)"
    >
      <span class="meta"
        ><BaseIcon
          :name="kind?.icon ?? 'ph:bell'"
          :width="17"
          :height="17"
        /><strong>{{ kind?.label ?? "Система" }}</strong
        ><time
          :datetime="item.createdAt"
          :title="formatInstant(item.createdAt)"
          >{{ stamp }}</time
        ></span
      >
      <strong class="event-title" v-if="item.source === 'system'">{{
        item.title
      }}</strong>
      <span
        class="notification-event__text"
        ref="text"
        :title="truncated ? item.body : undefined"
        >{{ item.body }}</span
      >
      <span v-if="truncated && !compact" class="expand">Полный текст</span>
    </button>
    <button
      v-if="!item.readAt"
      type="button"
      class="notification-event__read"
      aria-label="Отметить событие прочитанным"
      title="Отметить прочитанным"
      :disabled="disabled"
      @click="$emit('read', item)"
    >
      <BaseIcon name="ph:check" :width="18" :height="18" />
    </button>
    <div v-if="actions.length || item.category === 'RELEASE'" class="actions">
      <button
        v-for="action in actions"
        :key="action.path"
        type="button"
        :disabled="disabled"
        @click="$emit('navigate', item, action.path)"
      >
        {{ action.label
        }}<BaseIcon name="ph:arrow-up-right" :width="15" :height="15" />
      </button>
      <button
        v-if="item.category === 'RELEASE'"
        type="button"
        :disabled="disabled"
        @click="$emit('update', item)"
      >
        <BaseIcon name="ph:arrow-clockwise" :width="18" :height="18" />Проверить
        обновление
      </button>
    </div>
  </article>
</template>
<style scoped lang="scss">
@use "@/styles/media" as *;
.notification-event {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  min-width: 0;
  border-radius: 18px;
  padding: 0 10px 4px;
  background: color-mix(
    in srgb,
    var(--fv-color-accent) 5%,
    var(--fv-color-bg-primary)
  );
  border: 1px solid transparent;
  &.is-read {
    background: var(--fv-color-bg-primary);
    border-color: var(--fv-color-border);
  }
  &__read {
    position: absolute;
    top: 7px;
    right: 7px;
    width: var(--target);
    height: var(--target);
    padding: 0;
    background: var(--fv-color-bg-primary);
    color: var(--link);
    border: 1px solid var(--fv-color-border);
  }
  &__text,
  &.is-compact .event-title {
    overflow: hidden;
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: var(--lines, 3);
    white-space: pre-line;
    overflow-wrap: anywhere;
  }
  &.is-compact {
    --lines: 1;
    border-radius: 14px;
  }
  &:not(.is-read) .story {
    padding-right: calc(var(--target) + 9px);
    min-height: calc(var(--target) + 12px);
  }
  &.is-read &__text {
    color: var(--muted);
  }
}
.story {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  text-align: left;
  width: 100%;
  padding: 13px 6px 3px;
  gap: 6px;
  border-radius: 13px;
  font-size: 15px;
  line-height: 1.45;
  font-weight: 400;
  &:last-child,
  .notification-event:not(:has(.actions)) & {
    padding-bottom: 10px;
  }
}
.is-compact .story {
  gap: 3px;
  padding-top: 9px;
  font-size: 14px;
}
.meta {
  display: flex;
  align-items: center;
  gap: 2px 8px;
  flex-wrap: wrap;
  font-size: 13px;
  color: var(--link);
}
.is-read .meta {
  color: var(--muted);
}
.meta strong {
  font-weight: 500;
}
.meta time {
  margin-left: auto;
  color: var(--muted);
  font-size: 12px;
}
.event-title {
  font-size: 16px;
  line-height: 1.35;
}
.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0 8px;
  margin-top: auto;
  max-width: 100%;
}
.actions button,
.expand {
  padding: 0 7px;
  gap: 6px;
  color: var(--link);
  font-size: 14px;
  font-weight: 500;
}
.expand {
  padding: 0;
}
.notification-event:focus-within {
  background: var(--hover);
}
.notification-event__read:focus-visible {
  background: var(--fv-color-bg-inverted);
  color: var(--fv-color-text-inverted);
}
@include mediaHover {
  .notification-event:hover {
    background: var(--hover);
  }
  .notification-event__read:not(:disabled):hover {
    background: var(--fv-color-bg-inverted);
    color: var(--fv-color-text-inverted);
    border-color: transparent;
  }
  .actions button:hover {
    text-decoration: underline;
    text-underline-offset: 3px;
  }
}
@container (max-width:620px) {
  .meta {
    font-size: 12px;
    gap: 6px;
  }
  .event-title {
    font-size: 15px;
  }
  .story {
    font-size: 14px;
    gap: 5px;
  }
  .actions button {
    font-size: 13px;
  }
}
@container (max-width:425px) {
  .notification-event {
    padding-inline: 6px;
  }
}
@container (max-width:299px) {
  .meta time {
    margin-left: 0;
  }
}
</style>
