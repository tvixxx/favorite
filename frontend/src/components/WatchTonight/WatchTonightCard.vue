<script setup lang="ts">
import { computed } from "vue";
import BaseIcon from "@/components/BaseIcon/BaseIcon.vue";
import {
  GenreLabels,
  GenreValues,
} from "@/components/Genres/constants/genres.constants";
import MoviePoster from "@/components/MoviePoster/MoviePoster.vue";
import type { MovieApiResponse } from "@/stores/movies/types";
import { formatYear } from "@/utils";
import { contentTypeLabel } from "@/utils/content-kind";

const props = defineProps<{
  movie: MovieApiResponse;
  byType: boolean;
  byGenre: boolean;
}>();

const poster = computed(
  () => props.movie.poster?.thumbnailUrl || props.movie.poster?.url
);
const format = computed(() => contentTypeLabel(props.movie));
const year = computed(() =>
  props.movie.publishDate ? formatYear(props.movie.publishDate) : ""
);
const genres = computed(() =>
  props.movie.genres
    .map((value) => {
      const match = GenreValues.find(
        (genre) => genre.toUpperCase() === value.toUpperCase()
      );

      return match ? GenreLabels[match] : value;
    })
    .join(", ")
);
const reason = computed(() => {
  if (props.byType && props.byGenre) return "Подходит по типу и жанру. ";
  if (props.byType) return "Подходит по типу. ";
  if (props.byGenre) return "Подходит по жанру. ";

  return "";
});
</script>

<template>
  <article class="tonight-card" :class="{ long: movie.title.length > 42 }">
    <MoviePoster
      class="backdrop"
      :src="poster"
      :seed="movie.id"
      title=""
      aria-hidden="true"
      loading="eager"
    />
    <MoviePoster
      class="poster"
      :src="poster"
      :seed="movie.id"
      :title="movie.title"
      :meta="year ? `${format} / ${year}` : format"
      loading="eager"
    />
    <div class="summary">
      <div class="meta">
        <BaseIcon
          :name="movie.isSerial ? 'ph:monitor-play' : 'ph:film-slate'"
          :width="17"
          :height="17"
        />
        <span>{{ format }}</span>
        <time v-if="year">{{ year }}</time>
      </div>
      <h3 class="name">{{ movie.title }}</h3>
      <p v-if="genres" class="genres">{{ genres }}</p>
    </div>
    <div class="reason">
      <BaseIcon name="ph:bookmarks-simple" />
      <div>
        <strong>Из «Буду смотреть»</strong>
        <span>{{ reason }}Вы ещё не начинали просмотр.</span>
      </div>
    </div>
  </article>
</template>

<style scoped lang="scss">
@use "@/styles/media" as *;

.tonight-card {
  --art-width: 160px;
  --paper: var(--fv-color-bg-primary);
  position: relative;
  isolation: isolate;
  overflow: hidden;
  display: grid;
  grid-template-columns: var(--art-width) minmax(0, 1fr);
  gap: 22px;
  padding: 22px;
  border-radius: 20px;
  background: var(--fv-color-bg-secondary);
  color: color-mix(
    in srgb,
    var(--tonight-muted) 68%,
    var(--fv-color-bg-inverted)
  );
  font: 400 14px/20px var(--fv-font-ui);

  &::after {
    content: "";
    position: absolute;
    inset: 0;
    z-index: -1;
    background: linear-gradient(
        transparent 28%,
        color-mix(in srgb, var(--paper) 94%, transparent)
      ),
      linear-gradient(
        100deg,
        color-mix(in srgb, var(--paper) 4%, transparent),
        color-mix(in srgb, var(--paper) 90%, transparent) 39%,
        color-mix(in srgb, var(--paper) 77%, transparent)
      );
  }
}
.backdrop {
  position: absolute;
  inset: 0;
  z-index: -2;
  pointer-events: none;

  :deep(img) {
    width: calc(100% + 50px);
    height: calc(100% + 50px);
    object-position: 50% 42%;
    filter: blur(19px) saturate(1.25);
    transform: translate(-25px, -25px) scale(1.07);
  }
}
.poster {
  grid-row: span 2;
  align-self: start;
  height: auto;
  aspect-ratio: 2 / 3;
  border-radius: var(--fv-radius-sm);
  box-shadow: 0 6px 18px #120e1638, 0 1px 3px #0001;
}
.summary {
  align-self: end;
}
.meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  font-weight: 500;
  time {
    margin-left: 5px;
    padding-left: 11px;
    border-left: 1px solid color-mix(in srgb, currentColor 36%, transparent);
    line-height: 1;
  }
}
.name {
  margin: 9px 0 0;
  color: var(--fv-color-text-primary);
  font: 700 27px/1.13 var(--fv-font-display);
  letter-spacing: -0.035em;
  text-wrap: balance;
}
.genres {
  margin: 10px 0 0;
  text-wrap: pretty;
}
.reason {
  align-self: start;
  display: flex;
  gap: 10px;
  border-top: 1px solid
    color-mix(in srgb, var(--fv-color-text-primary) 16%, transparent);
  padding-top: 16px;
  strong,
  :deep(svg) {
    color: var(--fv-color-text-primary);
  }
  strong {
    display: block;
    font-weight: 700;
    margin-bottom: 2px;
  }
  :deep(svg) {
    margin-top: 1px;
  }
}
.long .name {
  font-size: clamp(18px, 4.7vw, 22px);
  text-wrap: pretty;
  line-height: 1.2;
}
@mixin stacked {
  .poster {
    grid-row: auto;
    align-self: center;
  }
  .summary {
    align-self: center;
  }
  .long .poster,
  .long .summary {
    align-self: start;
  }
  .reason {
    grid-column: 1 / -1;
    padding: 0;
    border: 0;
    gap: 8px;
  }
  .meta {
    gap: 0;
    :deep(svg) {
      display: none;
    }
    time {
      margin-left: 9px;
      padding-left: 9px;
    }
  }
}

@include mediaMax($tablet - 0.02px) {
  @include stacked;
  .tonight-card {
    --art-width: 112px;
    gap: 15px;
    padding: 15px;
    border-radius: 18px;
  }
  .name {
    font-size: clamp(20px, 5.6vw, 24px);
    margin-top: 7px;
  }
  .genres {
    margin-top: 7px;
  }
  @include mediaMaxHeight(740px) {
    .tonight-card {
      gap: 12px;
      padding: 12px;
    }
  }
}
@include mediaMax(374px) {
  .tonight-card {
    --art-width: 94px;
    gap: 12px;
    padding: 12px;
  }
}
@include mediaMaxHeight(500px) {
  @include mediaTablet {
    @include stacked;
  }
  @include mediaMin(500px) {
    .poster,
    .summary {
      align-self: start;
    }
  }
  .tonight-card {
    --art-width: 76px;
    gap: 8px 12px;
    padding: 10px;
  }
  .name {
    font-size: 19px;
    margin-top: 3px;
  }
  .genres {
    margin-top: 4px;
  }
  .reason,
  .genres,
  .meta {
    font-size: 13px;
    line-height: 17px;
  }
  .reason {
    :deep(svg) {
      display: none;
    }
    strong {
      display: inline;
      &::after {
        content: " — ";
      }
    }
  }
}
</style>
