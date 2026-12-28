<script lang="ts" setup>
import { computed } from "vue";
import { useModuleIntent } from "@/composable/useModuleIntent";
import { loadMovieDetail } from "@/router/movieNavigation";
import BaseIcon from "@/components/BaseIcon/BaseIcon.vue";
import MoviePoster from "@/components/MoviePoster/MoviePoster.vue";

interface Props {
  movieId?: string;
  posterSrc: string;
  priority?: boolean;
  title: string;
  meta?: string;
  /** Оценка (число — своя, строка — средняя «9.0»); пилюля скрыта при 0/пусто */
  rate?: number | string | null;
  /** Прогресс просмотра, % (0 — бар скрыт) */
  progressPercent?: number;
  /** Сердце: undefined — кнопки нет; true/false — залито/контур */
  favorite?: boolean;
  /** Каталог: вместо сердца — круглая красная «+» */
  addable?: boolean;
  inCollection?: boolean;
  horizontal?: boolean;
  /** Показывать кнопку удаления (hover на десктопе, всегда на тач) */
  deletable?: boolean;
  posterAlt?: string;
  busy?: boolean;
}

const props = withDefaults(defineProps<Props>(), {
  meta: "",
  rate: null,
  progressPercent: 0,
  favorite: undefined,
  addable: false,
  inCollection: undefined,
  deletable: false,
  posterAlt: "",
  busy: false,
});

const intent = useModuleIntent(
  loadMovieDetail,
  () => !!props.movieId && !props.addable
);
const showRate = computed<boolean>(() => {
  const r = props.rate;

  return r !== null && r !== undefined && r !== 0 && r !== "0" && r !== "";
});

const emit = defineEmits<{
  (e: "open"): void;
  (e: "toggle-favorite"): void;
  (e: "add"): void;
  (e: "delete"): void;
  (e: "poster-error"): void;
}>();
</script>

<template>
  <article
    class="movie-card"
    :data-movie-id="movieId"
    :class="{ 'movie-card--horizontal': horizontal }"
    tabindex="0"
    :aria-label="title"
    @pointerenter="intent.hover"
    @pointerleave="intent.cancel"
    @focus="intent.prepare"
    @blur="intent.cancel"
    @click="emit('open')"
    @keydown.enter.self.prevent="emit('open')"
    @keydown.space.self.prevent="emit('open')"
  >
    <div class="movie-card__poster-wrap">
      <MoviePoster
        :src="posterSrc"
        :seed="movieId || title"
        :title="title"
        :meta="meta"
        :alt="posterAlt || `${title} постер`"
        class="movie-card__poster"
        thumbnail
        :priority="priority"
        @error="emit('poster-error')"
      />

      <span v-if="showRate" class="movie-card__rate">{{ rate }}</span>

      <div class="movie-card__actions">
        <button
          v-if="deletable"
          type="button"
          class="movie-card__action movie-card__action--delete"
          aria-label="Удалить"
          :disabled="busy"
          @click.stop="emit('delete')"
        >
          <BaseIcon name="ph:trash" :width="18" :height="18" />
        </button>

        <button
          v-if="addable && inCollection === false"
          type="button"
          class="movie-card__action movie-card__action--add"
          aria-label="Добавить в коллекцию"
          :disabled="busy"
          @click.stop="emit('add')"
        >
          <BaseIcon name="ph:plus" :width="20" :height="20" />
        </button>

        <button
          v-else-if="favorite !== undefined"
          type="button"
          class="movie-card__action movie-card__action--fav"
          :class="{ 'movie-card__action--fav-on': favorite }"
          :aria-label="
            favorite ? 'Убрать из избранного' : 'Добавить в избранное'
          "
          :aria-pressed="favorite"
          :disabled="busy"
          @click.stop="emit('toggle-favorite')"
        >
          <BaseIcon
            :name="favorite ? 'ph:heart-fill' : 'ph:heart'"
            :width="19"
            :height="19"
          />
        </button>
      </div>

      <div
        v-if="progressPercent > 0"
        class="movie-card__progress"
        aria-hidden="true"
      >
        <div
          class="movie-card__progress-fill"
          :style="{ width: Math.min(progressPercent, 100) + '%' }"
        ></div>
      </div>
    </div>

    <div class="movie-card__body">
      <h3 class="movie-card__title">{{ title }}</h3>
      <p v-if="meta" class="movie-card__meta">{{ meta }}</p>
      <span v-if="addable && inCollection" class="movie-card__owned">
        <BaseIcon name="ph:check" :width="16" :height="16" />У меня
      </span>
      <slot />
    </div>
  </article>
</template>

<style lang="scss" scoped>
@use "../../styles/media" as *;

.movie-card {
  min-width: 0;
  cursor: pointer;

  &:focus-visible {
    outline: 2px solid var(--fv-color-accent);
    outline-offset: 4px;
    border-radius: var(--fv-radius-md);
  }

  &__poster-wrap {
    position: relative;
    aspect-ratio: 2 / 3;
    border-radius: var(--fv-radius-md);
    overflow: hidden;
    background: var(--fv-color-bg-secondary);
    box-shadow: var(--fv-shadow-card);
    transition: transform var(--fv-motion-base) var(--fv-ease),
      box-shadow var(--fv-motion-base) var(--fv-ease);
  }

  &:hover &__poster-wrap {
    transform: translateY(-4px);
    box-shadow: var(--fv-shadow-elevated);
  }

  &__poster {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }

  &__rate {
    position: absolute;
    top: 9px;
    left: 9px;
    height: 26px;
    padding: 0 9px;
    display: inline-flex;
    align-items: center;
    border-radius: 999px;
    // Непрозрачный светло-синий пилюль — читается поверх любого постера
    // (accent-soft = 12% на прозрачном, сквозь который видно картинку).
    background: color-mix(in srgb, var(--fv-color-accent) 16%, #fff);
    color: var(--fv-color-accent);
    font-size: 13px;
    font-weight: 500;
  }

  &__owned {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    margin-top: 6px;
    font-weight: 500;
    padding: 4px 10px;
    font-size: 13px;
    border-radius: var(--fv-radius-sm);
    background: var(--fv-color-positive-soft);
    color: var(--fv-color-text-primary);
    svg {
      color: var(--fv-color-positive);
    }
  }

  &__actions {
    position: absolute;
    top: 9px;
    right: 9px;
    display: flex;
    align-items: center;
    gap: 6px;
  }

  &__action {
    width: 36px;
    height: 36px;
    display: flex;
    align-items: center;
    justify-content: center;
    border: none;
    border-radius: 999px;
    cursor: pointer;
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.18);
    transition: transform var(--fv-motion-fast) var(--fv-ease),
      background var(--fv-motion-fast) var(--fv-ease);

    &:active {
      transform: scale(0.92);
    }

    &:disabled {
      opacity: 0.45;
      cursor: wait;
    }

    &--fav {
      background: var(--fv-color-bg-primary);
      color: var(--fv-color-text-primary);
    }

    &--fav-on {
      color: var(--fv-color-brand);
    }

    &--add {
      background: var(--fv-color-brand);
      color: #fff;

      &:hover {
        background: var(--fv-color-brand-hover);
      }
    }

    // Удаление: контекстное действие. На десктопе — по ховеру, на тач — всегда.
    &--delete {
      background: var(--fv-color-bg-primary);
      color: var(--fv-color-text-primary);

      &:hover {
        color: var(--fv-color-brand);
      }
    }
  }

  @include mediaHover {
    &__action--delete {
      opacity: 0;
      pointer-events: none;
      transition: opacity var(--fv-motion-fast) var(--fv-ease);
    }

    &:hover &__action--delete,
    &:focus-within &__action--delete {
      opacity: 1;
      pointer-events: auto;
    }
  }

  &__progress {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    height: 4px;
    background: rgba(0, 0, 0, 0.28);
  }

  &__progress-fill {
    height: 100%;
    background: var(--fv-color-brand);
  }

  &__body {
    margin-top: 11px;
  }

  &--horizontal {
    display: grid;
    grid-template-columns: clamp(94px, 28%, 138px) minmax(0, 1fr);
    gap: clamp(12px, 2vw, 22px);
    align-items: center;
    border-radius: var(--fv-radius-md);
    padding: clamp(12px, 2vw, 20px);
    background: var(--fv-color-bg-primary);
    box-shadow: var(--fv-shadow-card);

    .movie-card__body {
      min-width: 0;
      margin-top: 0;
    }

    .movie-card__title {
      font-family: var(--fv-font-display);
      font-size: clamp(16px, 2.4vw, 21px);
      overflow-wrap: anywhere;
      white-space: normal;
    }

    .movie-card__actions {
      top: 6px;
      right: 6px;
    }

    .movie-card__rate {
      top: auto;
      bottom: 10px;
    }
  }

  &__title {
    margin: 0;
    font-family: var(--fv-font-ui);
    font-size: 0.95rem;
    font-weight: 500;
    line-height: 1.25;
    color: var(--fv-color-text-primary);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  &__meta {
    margin: 2px 0 0;
    font-size: 0.82rem;
    color: var(--fv-color-text-secondary);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
}
</style>
