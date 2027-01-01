<script lang="ts" setup>
import type { Review } from "@/stores";
import ReviewText from "./ReviewText.vue";
import { computed, ref } from "vue";
import { Menu as AMenu, MenuItem as AMenuItem } from "ant-design-vue";
import BaseIcon from "@/components/BaseIcon/BaseIcon.vue";
import ConfirmDialog from "@/components/ConfirmDialog/ConfirmDialog.vue";
import { useDateTime } from "@/composable/useDateTime";

const { formatInstant, dateKey } = useDateTime();

const props = withDefaults(
  defineProps<{
    review: Review;
    isEditing?: boolean;
    canEdit?: boolean;
    canReport?: boolean;
    busy?: boolean;
  }>(),
  { canEdit: false, busy: false }
);

const emit = defineEmits<{
  edit: [review: Review];
  delete: [reviewId: string];
  report: [reviewId: string];
}>();

const authorLabel = computed(() => {
  if (props.canEdit) {
    return "Вы";
  }

  return props.review.user?.fullName?.trim() || "Пользователь";
});

/** «только что» / «2 часа назад» / дата — как в эталоне */
const timeLabel = computed(() => {
  const raw = props.review.createdAt;

  if (!raw) {
    return "";
  }

  const created = new Date(raw).getTime();

  if (Number.isNaN(created)) {
    return "";
  }

  const minutes = Math.floor((Date.now() - created) / 60000);

  if (minutes < 1) {
    return "только что";
  }

  if (minutes < 60) {
    return `${minutes} мин назад`;
  }

  const hours = Math.floor(minutes / 60);

  if (hours < 24) {
    return `${hours} ч назад`;
  }

  const currentDay = dateKey(new Date());
  const createdDay = dateKey(raw);
  const days =
    currentDay && createdDay
      ? Math.round(
          (Date.parse(currentDay + "T00:00:00Z") -
            Date.parse(createdDay + "T00:00:00Z")) /
            86400000
        )
      : Math.floor(hours / 24);

  if (days === 1) {
    return "вчера";
  }

  if (days < 7) {
    return `${days} дн назад`;
  }

  return formatInstant(raw, {
    day: "numeric",
    month: "long",
  });
});

const isDeleteOpen = ref(false);

const confirmDelete = (): void => {
  emit("delete", props.review.id);
  isDeleteOpen.value = false;
};
</script>

<template>
  <div
    class="review-item"
    :class="{
      'review-item--editing': isEditing,
      'review-item--mine': props.canEdit,
    }"
  >
    <div class="review-item__header">
      <div class="review-item__author">
        <strong>{{ authorLabel }}</strong>
        <span v-if="timeLabel">{{ timeLabel }}</span>
      </div>
      <span class="review-item__rating">{{ review.rate }}<small>/10</small></span>
      <span v-if="props.canEdit" class="review-item__badge">Ваш отзыв</span>
      <span v-if="review.hiddenAt" class="review-item__badge"
        >Скрыт модератором</span
      >
      <a-dropdown v-if="canReport" :trigger="['click']">
        <a-button type="text" aria-label="Действия с отзывом"
          ><BaseIcon name="ph:dots-three" :width="18" :height="18"
        /></a-button>
        <template #overlay
          ><a-menu
            ><a-menu-item key="report" @click="emit('report', review.id)"
              >Пожаловаться</a-menu-item
            ></a-menu
          ></template
        >
      </a-dropdown>

      <div v-if="props.canEdit" class="review-item__actions">
        <button
          type="button"
          aria-label="Редактировать отзыв"
          :disabled="busy"
          class="review-item__action-btn"
          :class="{ 'review-item__action-btn--active': isEditing }"
          @click="emit('edit', review)"
        >
          <BaseIcon name="ph:pencil-simple" :width="18" :height="18" />
        </button>
        <button
          type="button"
          aria-label="Удалить отзыв"
          :disabled="busy"
          class="review-item__action-btn review-item__action-btn--danger"
          @click="isDeleteOpen = true"
        >
          <BaseIcon name="ph:trash" :width="18" :height="18" />
        </button>
      </div>
    </div>

    <ReviewText
      class="review-item__text"
      :review-id="review.id"
      :text="review.text"
      :is-spoiler="review.isSpoiler"
    />

    <ConfirmDialog
      v-model="isDeleteOpen"
      title="Удалить отзыв?"
      description="Отзыв будет удалён безвозвратно."
      @confirm="confirmDelete"
    />
  </div>
</template>

<style scoped lang="scss">
.review-item {
  border-bottom: 1px solid var(--fv-color-border);
  padding-bottom: 16px;

  &__header {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    margin-bottom: 8px;

    :deep(.ant-btn) {
      width: var(--detail-action-height);
      padding: 0;
      display: grid;
      place-items: center;
    }
  }

  &__author {
    flex: 1 1 110px;
    display: flex;
    align-items: baseline;
    gap: 4px 10px;
    flex-wrap: wrap;
    font-size: 15px;

    span {
      font-size: 13px;
      color: var(--fv-color-text-secondary);
    }
  }

  &__badge {
    padding: 2px 10px;
    border-radius: 999px;
    background: var(--fv-color-bg-secondary);
    font-size: 12px;
    font-weight: 500;
  }

  &__rating {
    font: 500 19px/24px var(--fv-font-display);

    small {
      margin-left: 4px;
      font: 400 13px/1.2 var(--fv-font-ui);
    }
  }

  &__actions {
    display: flex;
    gap: 8px;
    margin-inline-start: auto;
  }

  &__action-btn {
    width: var(--detail-action-height);
    height: var(--detail-action-height);
    border-radius: 50%;
    border: 1.5px solid var(--fv-color-border);
    background: var(--fv-color-bg-primary);
    color: var(--fv-color-text-primary);
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    transition: all var(--fv-motion-slow) var(--fv-ease);

    &:hover {
      border-color: var(--fv-color-accent);
      background: var(--fv-color-accent-soft);
    }

    &:focus-visible {
      outline: 2px solid var(--fv-color-accent);
      outline-offset: 2px;
    }

    &--active {
      border-color: var(--fv-color-accent);
      color: var(--fv-color-accent);
      background: color-mix(
        in srgb,
        var(--fv-color-accent) 10%,
        var(--fv-color-bg-primary)
      );
    }

    // Удаление — нейтральная до наведения, «опасная» на hover (эталон)
    &--danger {
      color: var(--fv-color-text-secondary);

      &:hover {
        border-color: var(--fv-color-negative);
        color: var(--fv-color-negative);
        background: color-mix(
          in srgb,
          var(--fv-color-negative) 10%,
          transparent
        );
      }
    }
  }

  &__text {
    font-size: 16px;
    line-height: var(--fv-text-p3-lh);
    color: var(--fv-color-text-primary);
    margin: 0;
    white-space: pre-line;
  }
}
</style>
