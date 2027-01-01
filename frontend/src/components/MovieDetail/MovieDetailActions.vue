<script setup lang="ts">
import BaseIcon from "@/components/BaseIcon/BaseIcon.vue";
import MovieShareButton from "@/components/MovieShareButton/MovieShareButton.vue";
import WatchStatusSelect from "@/components/WatchStatusSelect/WatchStatusSelect.vue";
import type { UserMovie, WatchStatus } from "@/stores";

const { entry, saving, listCount } = defineProps<{
  entry: UserMovie;
  listCount: number | null;
  saving: boolean;
}>();
const status = defineModel<WatchStatus>({ required: true });
const emit = defineEmits<{
  rate: [];
  lists: [];
  favorite: [];
  later: [];
}>();
</script>

<template>
  <div class="detail-actions">
    <WatchStatusSelect v-model="status" compact :disabled="saving" />
    <div class="detail-actions__primary">
      <button
        type="button"
        class="detail-action detail-actions__rate"
        @click="emit('rate')"
      >
        <BaseIcon name="ph:star" :width="18" :height="18" />
        {{ entry.personalRate ? "Изменить оценку" : "Оценить" }}
      </button>
      <button
        type="button"
        class="detail-action detail-actions__lists"
        :class="{ 'detail-actions__lists_active': listCount }"
        :aria-label="
          listCount
            ? 'Изменить списки, выбрано ' + listCount
            : 'Добавить в список'
        "
        @click="emit('lists')"
      >
        <BaseIcon name="ph:list-plus" :width="18" :height="18" />
        <span v-if="listCount"
          >Списки {{ listCount > 99 ? "99+" : listCount }}</span
        >
        <span v-else>В список</span>
      </button>
    </div>
    <div class="detail-actions__quick">
      <button
        type="button"
        class="detail-action"
        :aria-label="
          entry.isFavorite ? 'Убрать из избранного' : 'Добавить в избранное'
        "
        :title="entry.isFavorite ? 'В избранном' : 'Добавить в избранное'"
        :aria-pressed="entry.isFavorite"
        @click="emit('favorite')"
      >
        <BaseIcon
          :name="entry.isFavorite ? 'ph:heart-fill' : 'ph:heart'"
          :width="18"
          :height="18"
        />
      </button>
      <button
        type="button"
        class="detail-action"
        aria-label="Смотреть позже"
        :title="entry.seeLater ? 'В списке «Смотреть позже»' : 'Смотреть позже'"
        :aria-pressed="entry.seeLater"
        @click="emit('later')"
      >
        <BaseIcon name="ph:clock" :width="18" :height="18" />
      </button>
      <MovieShareButton
        class="detail-action"
        compact
        :movie-id="entry.movieId"
        :movie-title="entry.movie.title"
        title="Скопировать ссылку"
      />
    </div>
  </div>
</template>

<style scoped lang="scss">
@use "@/styles/media" as *;
@use "./action" as *;

.detail-actions {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 16px 24px;
  border-radius: 0 0 var(--fv-radius-lg) var(--fv-radius-lg);
  background: var(--fv-color-bg-primary);

  @include mediaTablet {
    position: sticky;
    top: var(--fv-topbar-height);
    z-index: 5;
  }

  .detail-action {
    @include detailAction;
  }

  &__primary,
  &__quick {
    display: flex;
    gap: 8px;
  }

  &__quick {
    margin-left: auto;

    .detail-action {
      width: var(--detail-action-height);
      padding: 0;
      box-shadow: none;

      &[aria-pressed="true"] {
        color: color-mix(
          in srgb,
          var(--fv-color-brand) 86%,
          var(--fv-color-text-primary)
        );
        background: color-mix(
          in srgb,
          var(--fv-color-brand) 10%,
          var(--fv-color-bg-primary)
        );
        border-color: transparent;
      }
    }
  }

  .detail-actions__rate {
    color: white;
    background: var(--fv-color-brand-button);
    font-weight: 700;
    border-color: transparent;

    @include mediaHover {
      &:hover {
        filter: brightness(0.92);
      }
    }
  }

  .detail-actions__lists_active {
    background: var(--fv-color-bg-secondary);
    white-space: nowrap;
    padding-inline: 7px;
  }

  @include mediaMax($desktopXS - 0.02px) {
    padding: 14px 16px;
    gap: 8px;
  }

  @include mediaMax($tablet - 0.02px) {
    padding-block: 12px;
    gap: 6px;

    &__quick {
      gap: 6px;
    }

    &__primary {
      position: fixed;
      bottom: 0;
      inset-inline: 0;
      z-index: 80;
      padding: 10px 16px calc(10px + env(safe-area-inset-bottom, 0px));
      border-top: 1px solid var(--fv-color-border);
      background: var(--fv-color-bg-primary);
    }

    &__rate {
      flex: 1;
    }

    &__lists {
      flex: 0 1 36%;
    }
  }

  @include mediaMax(540px) {
    padding-inline: 12px;
  }

  @include mediaMax(374px) {
    padding: 10px 8px;
    gap: 4px;

    &__quick {
      gap: 4px;
    }

    &__lists {
      flex: 0 0 var(--detail-action-height);
      padding: 0;

      span {
        display: none;
      }
    }
  }
}
</style>
