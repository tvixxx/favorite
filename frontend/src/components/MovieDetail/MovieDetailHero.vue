<script setup lang="ts">
import { computed, shallowRef, useTemplateRef } from "vue";
import { useResizeObserver } from "@vueuse/core";
import BaseIcon from "@/components/BaseIcon/BaseIcon.vue";
import BaseModal from "@/components/BaseModal/BaseModal.vue";
import MoviePoster from "@/components/MoviePoster/MoviePoster.vue";
import { countriesLabelsRu } from "@/constants/countries/production-countries";
import { FALLBACK_IMAGE_URL } from "@/constants/movies";
import type { Movie } from "@/stores";
import { formatYear, PLURAL, pluralize } from "@/utils";
import { contentTypeLabel } from "@/utils/content-kind";

const { movie, personalRate } = defineProps<{
  movie: Movie;
  personalRate: number | null;
}>();
const emit = defineEmits<{ rate: []; reviews: [] }>();
const titles = useTemplateRef<HTMLDivElement>("titles");
const expanded = shallowRef(false);
const truncated = shallowRef(false);

useResizeObserver(titles, () => {
  if (expanded.value || !titles.value) return;

  // У Favorite Display выносные элементы могут выходить за line-height даже в одну строку.
  truncated.value = Array.from(titles.value.children).some((item) => {
    const lineHeight = parseFloat(getComputedStyle(item).lineHeight);

    return item.scrollHeight - item.clientHeight > lineHeight / 2;
  });
});

const posterOpen = shallowRef(false);
const failed = shallowRef(false);
const poster = computed(() =>
  failed.value || movie.imageUrl === FALLBACK_IMAGE_URL ? "" : movie.imageUrl
);
const average = computed(() =>
  movie.averageRating?.toFixed(1).replace(".", ",")
);
const alternateTitles = computed(() =>
  [...new Set([movie.titleEn, movie.originalTitle])].filter(
    (title): title is string => !!title && title !== movie.title
  )
);
</script>

<template>
  <div class="detail-panel" :class="{ 'detail-panel_empty': !poster }">
    <img
      v-if="poster"
      class="detail-panel__backdrop"
      :src="poster"
      alt=""
      aria-hidden="true"
      referrerpolicy="no-referrer"
      @error="failed = true"
    />
    <button
      v-if="poster"
      type="button"
      class="detail-panel__poster"
      aria-label="Открыть постер"
      @click="posterOpen = true"
    >
      <MoviePoster
        class="detail-panel__poster-img"
        :src="poster"
        :title="movie.title"
        priority
        @error="failed = true"
      />
    </button>
    <div class="detail-panel__info">
      <div class="detail-panel__facts">
        <span>
          <BaseIcon
            :name="movie.isSerial ? 'ph:monitor' : 'ph:film-slate'"
            :width="16"
            :height="16"
          />
          {{ contentTypeLabel(movie) }}
        </span>
        <span v-if="movie.publishDate">{{
          formatYear(movie.publishDate)
        }}</span>
        <span v-if="movie.countryCodes?.length" class="detail-panel__countries">
          {{ countriesLabelsRu(movie.countryCodes) }}
        </span>
      </div>
      <div ref="titles" :class="{ 'detail-panel__clamped': !expanded }">
        <h1>{{ movie.title }}</h1>
        <p v-for="title in alternateTitles" :key="title">{{ title }}</p>
      </div>
      <button
        v-if="truncated"
        type="button"
        class="detail-panel__expand"
        :aria-expanded="expanded"
        @click="expanded = !expanded"
      >
        {{ expanded ? "Свернуть" : "Полное название" }}
        <BaseIcon
          :name="expanded ? 'ph:caret-up' : 'ph:caret-down'"
          :width="18"
          :height="18"
        />
      </button>
      <p
        v-if="movie.isSerial && (movie.seasonCount || movie.episodeCount)"
        class="detail-panel__series"
      >
        <span v-if="movie.seasonCount">{{
          pluralize(movie.seasonCount, PLURAL.season)
        }}</span>
        <span v-if="movie.episodeCount">{{
          pluralize(movie.episodeCount, PLURAL.episode)
        }}</span>
      </p>
    </div>
    <div class="detail-panel__scores">
      <button type="button" @click="emit('rate')">
        Моя оценка
        <span>
          <b class="detail-panel__rate-num detail-panel__rate-num_mine">{{
            personalRate || "—"
          }}</b>
          <small v-if="personalRate">/10</small>
        </span>
      </button>
      <button type="button" @click="emit('reviews')">
        По отзывам
        <span>
          <b class="detail-panel__rate-num">{{ average ?? "—" }}</b>
          <small v-if="average">/10</small>
        </span>
      </button>
    </div>
    <BaseModal v-if="posterOpen && poster" v-model="posterOpen" hide-footer>
      <template #title>{{ movie.title }}</template>
      <template #body>
        <img
          :src="poster"
          :alt="movie.title"
          class="detail-panel__full"
          referrerpolicy="no-referrer"
        />
      </template>
    </BaseModal>
  </div>
</template>

<style scoped lang="scss">
@use "@/styles/media" as *;

.detail-panel {
  position: relative;
  isolation: isolate;
  overflow: hidden;
  display: grid;
  grid-template-columns: var(--detail-poster-width) minmax(0, 1fr);
  align-content: center;
  align-items: center;
  gap: 24px 28px;
  padding: var(--detail-hero-padding);
  border-radius: var(--fv-radius-lg) var(--fv-radius-lg) 0 0;
  background: linear-gradient(110deg, #181c21, #455263);
  color: white;
  overflow-wrap: anywhere;

  &__backdrop,
  &::after {
    position: absolute;
    inset: 0;
    z-index: -1;
    width: 100%;
    height: 100%;
    pointer-events: none;
  }

  &__backdrop {
    object-fit: cover;
    object-position: center top;
    filter: blur(16px);
  }

  &::after {
    content: "";
    background: linear-gradient(
      90deg,
      rgb(8 10 14 / 77%),
      rgb(8 10 14 / 73%) 62%,
      rgb(8 10 14 / 56%)
    );
  }

  button {
    background: transparent;
    border: 0;
    padding: 0;
    color: inherit;
    cursor: pointer;

    &:focus-visible {
      outline: 2px solid white;
      outline-offset: 3px;
    }
  }

  &__clamped {
    h1,
    p {
      display: -webkit-box;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 3;
      overflow: hidden;
    }

    p {
      -webkit-line-clamp: 1;
    }
  }

  &__expand {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: var(--detail-action-height);
    font: 500 14px/20px var(--fv-font-ui);
  }

  &__poster {
    grid-row: span 2;
    width: 100%;
    aspect-ratio: 2 / 3;
    border-radius: 14px;
    box-shadow: var(--fv-shadow-middle);
    overflow: hidden;
    cursor: zoom-in;
  }

  &__poster-img {
    border-radius: inherit;
  }

  &__full {
    display: block;
    margin: auto;
    max-width: 100%;
    max-height: 70dvh;
    border-radius: var(--fv-radius-sm);
  }

  &__info {
    align-self: end;
    max-width: 720px;
  }

  &__facts,
  &__facts span,
  &__series {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  &__facts {
    flex-wrap: wrap;
    font: 500 14px/18px var(--fv-font-ui);
    column-gap: 12px;

    span + span {
      border-left: 1px solid rgb(255 255 255 / 45%);
      padding-left: 12px;
    }
  }

  h1 {
    margin: 10px 0 0;
    font: 700 clamp(32px, 3.3vw, 46px) / 1.07 var(--fv-font-display);
    text-wrap: balance;
    color: inherit;
    letter-spacing: -1.6px;
  }

  p {
    margin: 8px 0 0;
    flex-wrap: wrap;
    column-gap: 16px;
    font: 400 16px/1.35 var(--fv-font-ui);
  }

  &__scores {
    display: flex;
    gap: 24px;
    align-self: start;

    button {
      display: grid;
      justify-items: start;
      gap: 3px;
      font: 400 13px/20px var(--fv-font-ui);

      + button {
        border-left: 1px solid rgb(255 255 255 / 28%);
        padding-left: 24px;
      }

      @include mediaHover {
        &:hover {
          text-decoration: underline;
        }
      }
    }

    small {
      margin-left: 4px;
      font-size: 13px;
    }
  }

  &__rate-num {
    font: 700 26px/30px var(--fv-font-display);
    letter-spacing: -0.7px;
  }

  &_empty {
    grid-template-columns: 1fr;

    &::after {
      content: none;
    }
  }

  @include mediaMax($tablet - 0.02px) {
    gap: 14px 16px;

    &::after {
      background: rgb(18 18 25 / 66%);
    }

    &__facts {
      column-gap: 8px;
      font-size: 12px;
      line-height: 16px;

      span + span {
        padding-left: 8px;
      }
    }

    h1 {
      font-size: clamp(23px, 5.7vw, 32px);
      line-height: 1.13;
      letter-spacing: -0.85px;
      margin-top: 8px;
    }

    p {
      margin-top: 5px;
      font-size: 14px;
    }

    &__rate-num {
      font-size: 21px;
      line-height: 25px;
    }
  }

  @include mediaMax(540px) {
    gap: 16px 14px;

    &__poster {
      grid-row: auto;
      border-radius: 11px;
    }

    &__info {
      align-self: center;
    }

    &__facts span.detail-panel__countries {
      width: 100%;
      padding-left: 0;
      border: none;
    }

    &__scores {
      border-top: 1px solid rgb(255 255 255 / 28%);
      padding-top: 12px;
      grid-column: 1/-1;
      gap: 0;

      button,
      button + button {
        display: flex;
        align-items: center;
        justify-content: center;
        flex: 1;
        font-size: 12px;
        line-height: 16px;
        gap: 8px;
        padding: 0;
      }
    }
  }

  @include mediaMax(374px) {
    h1 {
      font-size: 21px;
    }

    &__scores button,
    &__scores button + button {
      gap: 4px;
    }

    small {
      display: none;
    }
  }
}
</style>
