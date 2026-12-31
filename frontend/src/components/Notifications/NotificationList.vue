<script setup lang="ts">
import BaseIcon from "@/components/BaseIcon/BaseIcon.vue";
import SkeletonBar from "@/components/Skeleton/SkeletonBar.vue";
import { avatarGradient, avatarLetter } from "@/composable/useAvatarGradient";
import { useDateTime } from "@/composable/useDateTime";
import type { NotificationDto } from "@/stores/notifications/types";
import type { notificationPreview } from "@/utils/notificationText";

defineProps<{
  rows: {
    item: NotificationDto;
    preview: ReturnType<typeof notificationPreview>;
  }[];
  placeholders: number;
  saving: boolean;
}>();

defineEmits<{ open: [item: NotificationDto]; read: [item: NotificationDto] }>();

const { dateKey, formatInstant } = useDateTime();

function timeLabel(value: string): string {
  return formatInstant(
    value,
    dateKey(value) === dateKey(new Date())
      ? { hour: "2-digit", minute: "2-digit" }
      : { day: "2-digit", month: "2-digit" }
  );
}
</script>

<template>
  <ul class="notification-list">
    <li
      v-for="n in placeholders"
      :key="n"
      class="notification-list__row"
      aria-hidden="true"
    >
      <div class="notification-list__item">
        <SkeletonBar
          class="notification-list__avatar"
          width="var(--avatar-size)"
          circle
        />
        <div class="notification-list__copy">
          <div class="notification-list__title">
            <SkeletonBar width="47%" height="13px" />
            <SkeletonBar width="36px" height="10px" />
          </div>
          <SkeletonBar width="88%" height="11px" />
        </div>
      </div>
      <SkeletonBar class="notification-list__read" width="40px" circle />
    </li>
    <li
      v-for="{ item, preview } in rows"
      :key="item.id"
      class="notification-list__row"
    >
      <button
        type="button"
        class="notification-list__item"
        :aria-disabled="saving"
        @click="$emit('open', item)"
      >
        <span
          v-if="preview.sender"
          class="notification-list__avatar"
          :style="{ background: avatarGradient(preview.sender) }"
          aria-hidden="true"
        >
          {{ avatarLetter(preview.title) }}
          <span class="notification-list__kind"
            ><BaseIcon :name="preview.icon" :width="13" :height="13"
          /></span>
        </span>
        <span
          v-else
          class="notification-list__avatar notification-list__avatar--system"
          aria-hidden="true"
        >
          <BaseIcon :name="preview.icon" :width="22" :height="22" />
        </span>
        <span class="notification-list__copy">
          <span class="notification-list__title">
            <strong :title="preview.title">{{ preview.title }}</strong>
            <time
              :datetime="item.createdAt"
              :title="formatInstant(item.createdAt)"
              >{{ timeLabel(item.createdAt) }}</time
            >
          </span>
          <span class="notification-list__text" :title="preview.text">{{
            preview.text
          }}</span>
        </span>
      </button>
      <button
        type="button"
        class="notification-list__read"
        :aria-disabled="saving"
        :aria-label="'Отметить прочитанным — ' + preview.title"
        title="Отметить прочитанным"
        @click="$emit('read', item)"
      >
        <BaseIcon name="ph:check" />
      </button>
    </li>
  </ul>
</template>

<style scoped lang="scss">
@use "@/styles/media" as *;

.notification-list {
  --avatar-size: 42px;
  --row-hover: color-mix(
    in srgb,
    var(--fv-color-accent) 9%,
    var(--fv-color-bg-primary)
  );
  display: grid;
  gap: 6px;
  padding: 0;
  margin: 0;
  list-style: none;

  &__row {
    position: relative;
    display: flex;
    align-items: center;
    min-width: 0;
    min-height: 80px;
    background: var(--fv-color-bg-primary);
    border-radius: 18px;
    padding-right: 10px;
    gap: 6px;

    @include mediaHover {
      &:not([aria-hidden]):hover {
        background: var(--row-hover);
      }
    }
    &:has(:focus-visible) {
      background: var(--row-hover);
    }
  }

  button {
    background: transparent;
    color: inherit;
    border: 0;
    font: inherit;
    cursor: pointer;
    &[aria-disabled="true"] {
      cursor: wait;
    }
    &:focus-visible {
      outline: 2px solid var(--fv-color-accent);
      outline-offset: -2px;
    }
  }

  &__item {
    display: flex;
    align-items: center;
    align-self: stretch;
    gap: 14px;
    flex: 1;
    min-width: 0;
    padding: 8px 2px 8px 12px;
    text-align: left;
    border-radius: inherit;
    &::after {
      content: "";
      position: absolute;
      inset: 0;
      border-radius: inherit;
    }
  }

  &__avatar {
    position: relative;
    display: grid;
    place-items: center;
    flex: none;
    width: var(--avatar-size);
    height: var(--avatar-size);
    border-radius: 50%;
    font: 500 16px/1 var(--fv-font-ui);
    color: white;

    &--system {
      border-radius: 14px;
      background: var(--fv-color-accent-soft);
      color: var(--fv-color-text-primary);
    }
  }

  &__kind {
    position: absolute;
    bottom: -3px;
    right: -4px;
    display: grid;
    place-items: center;
    width: 21px;
    height: 21px;
    border: 1px solid var(--fv-color-border);
    border-radius: 50%;
    background: var(--fv-color-bg-primary);
    color: var(--fv-color-text-primary);
  }

  &__copy {
    position: relative;
    flex: 1;
    min-width: 0;
    display: grid;
    gap: 4px;
    grid-template-columns: minmax(0, 1fr);
    font: 400 14px/19px var(--fv-font-ui);
  }
  &__copy > .skel {
    margin-block: 4px;
  }
  &__title {
    display: flex;
    justify-content: space-between;
    align-items: center;
    min-height: 20px;
    gap: 8px;

    strong {
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
      font-weight: 700;
    }
    time {
      flex: none;
      font-size: 12px;
      color: var(--fv-color-text-secondary);
    }
  }

  &__text {
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
    overflow-wrap: anywhere;
    color: var(--fv-color-text-secondary);
  }

  &__read {
    position: relative;
    display: grid;
    place-items: center;
    flex: 0 0 40px;
    width: 40px;
    height: 40px;
    padding: 0;
    border-radius: 50%;
  }

  &__read:not(.skel) {
    color: var(--fv-color-text-secondary);
    border: 1px solid var(--fv-color-border);
    background: var(--fv-color-bg-primary);
    @include mediaHover {
      &:hover {
        color: var(--fv-color-text-inverted);
        background: var(--fv-color-bg-inverted);
        border-color: transparent;
      }
    }
    &:active {
      color: white;
      background: var(--fv-color-brand-button);
    }
  }

  @include mediaMax(480px) {
    &__row {
      padding-right: 8px;
      gap: 4px;
    }
    &__item {
      gap: 11px;
      padding-left: 10px;
    }
    --avatar-size: 36px;
    &__avatar {
      font-size: 14px;
    }
    &__kind {
      width: 18px;
      height: 18px;
    }
    &__text {
      font-size: 13px;
    }
  }
  @include mediaMax(359px) {
    &__row {
      padding-right: 4px;
      gap: 2px;
    }
    &__item {
      gap: 8px;
      padding-left: 8px;
    }
    &__title {
      gap: 4px;
    }
  }
}
</style>
