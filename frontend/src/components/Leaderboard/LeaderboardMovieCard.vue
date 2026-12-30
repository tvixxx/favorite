<script setup lang="ts">
import { computed, shallowRef, watch } from "vue";
import MoviePoster from "@/components/MoviePoster/MoviePoster.vue";
import BaseIcon from "@/components/BaseIcon/BaseIcon.vue";
import SkeletonBar from "@/components/Skeleton/SkeletonBar.vue";
import type { LeaderboardMovieRow } from "@/stores/leaderboard";
import { formatYear } from "@/utils";
import { formatCount, rating, votes } from "./ranking";

const props = defineProps<{
  movie: LeaderboardMovieRow | null;
  first: boolean;
  offline: boolean;
  single: boolean;
}>();
const emit = defineEmits<{ open: [movieId: string] }>();
const posterReady = shallowRef(false);

watch(
  () => props.movie?.posterUrl,
  () => {
    posterReady.value = false;
  }
);

const label = computed(() => (props.movie ? rating(props.movie) : null));
const year = computed(() =>
  props.movie?.publishDate ? formatYear(props.movie.publishDate) : ""
);
</script>

<template>
  <button
    type="button"
    class="tile"
    :class="{ 'tile--single': single }"
    :disabled="!movie || offline"
    :aria-label="
      movie
        ? `Место ${formatCount(movie.rank)}, ${movie.title}, ${
            label
              ? label + ' из 10, ' + votes(movie.ratingsCount)
              : 'без оценок'
          }${movie.inCollection ? ', в коллекции' : ''}`
        : undefined
    "
    @click="movie && emit('open', movie.movieId)"
  >
    <span class="poster" @load.capture="posterReady = true">
      <SkeletonBar
        v-if="!posterReady"
        class="poster-loader"
        aria-hidden="true"
        height="100%"
        radius="0"
      />
      <template v-if="movie">
        <MoviePoster
          :src="movie.posterUrl"
          :title="movie.title"
          :seed="movie.movieId"
          :priority="first"
          thumbnail
        />
        <span class="rank" :class="'rank-' + movie.rank">{{
          formatCount(movie.rank)
        }}</span>
        <span v-if="label" class="rating"
          ><BaseIcon name="ph:star-fill" :width="16" :height="16" />{{
            label
          }}</span
        >
        <span v-if="movie.inCollection" class="saved"
          ><BaseIcon name="ph:check-circle-fill" :width="17" :height="17" />В
          коллекции</span
        >
      </template>
    </span>
    <span class="caption">
      <template v-if="movie">
        <strong :title="movie.title">{{ movie.title }}</strong>
        <span class="meta"
          ><span v-if="year">{{ year }}</span
          ><span>{{
            label ? votes(movie.ratingsCount) : "Без оценок"
          }}</span></span
        >
      </template>
      <template v-else>
        <SkeletonBar width="90%" height="16px" />
        <SkeletonBar class="second" width="60%" height="12px" />
      </template>
    </span>
  </button>
</template>

<style scoped lang="scss">
@use "@/styles/media" as *;

.tile {
  padding: 0;
  display: flex;
  flex-direction: column;
  align-items: stretch;
  justify-content: flex-start;
  gap: 12px;
  min-width: 0;
  background: transparent;
  color: inherit;
  text-align: left;
  cursor: pointer;
  border: none;
  border-radius: var(--fv-radius-md);
  font-family: var(--fv-font-ui);
}
.tile:disabled {
  cursor: default;
}
.poster {
  position: relative;
  display: block;
  overflow: hidden;
  aspect-ratio: 2/3;
  width: 100%;
  border-radius: 16px;
  background: var(--fv-color-bg-container);
  box-shadow: var(--fv-shadow-card);
}
.poster .poster-loader {
  position: absolute;
  inset: 0;
  pointer-events: none;
}
.rank,
.rating,
.saved {
  position: absolute;
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 5px;
  border-radius: 18px;
}
.rank {
  top: 9px;
  left: 9px;
  background: #fff;
  color: #1d2023;
  min-width: 32px;
  height: 32px;
  padding: 0 6px;
  box-shadow: 0 0 0 2px #fff;
  font-size: 16px;
  font-weight: 700;
}
.rank-1 {
  color: #895801;
  background: #fff0c8;
}
.rank-2 {
  color: #465774;
  background: #e4e9f1;
}
.rank-3 {
  color: #874221;
  background: #f7e0d1;
}
.rating,
.saved {
  right: 9px;
  top: 9px;
  padding: 6px 10px;
  background: rgb(20 23 32 / 92%);
  color: white;
  font-size: 0.9rem;
  font-weight: 500;
  line-height: 1.2;
}
.rating svg {
  color: #fac031;
}
.saved {
  inset: auto auto 9px 9px;
  font-size: 13px;
}
.saved svg {
  color: #71e6af;
}
.poster:has(.movie-poster__caption) .saved {
  bottom: 24%;
}
.caption {
  min-width: 0;
  min-height: 58px;
}
.caption strong {
  font: 500 0.95rem/1.25 var(--fv-font-ui);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  overflow-wrap: anywhere;
}
.meta {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 12px;
  color: var(--fv-color-text-secondary);
  font: 400 0.82rem/1.36 var(--fv-font-ui);
  margin-top: 2px;
}
.second {
  margin-top: 6px;
}
@include mediaHover {
  .tile:hover:not(:disabled) strong {
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  .tile:hover:not(:disabled) .poster {
    box-shadow: var(--fv-shadow-middle);
  }
}
.tile--single {
  background: var(--fv-color-bg-primary);
  width: 100%;
  flex-direction: row;
  align-items: center;
  gap: 28px;
  padding: 28px;
  border-radius: 22px;
}
.tile--single .poster {
  width: 190px;
  flex-shrink: 0;
}
.tile--single .caption {
  width: min(100%, 340px);
  min-height: calc(2 * 24px * 1.2 + 8px + 0.82rem * 1.36);
}
.tile--single strong {
  font: 700 24px/1.2 var(--fv-font-display);
}
.tile--single .meta {
  margin-top: 8px;
}
@include mediaMax(700px) {
  .tile {
    gap: 10px;
  }
  .poster {
    border-radius: 14px;
  }
  .rank {
    min-width: 28px;
    height: 28px;
    font-size: 15px;
    box-shadow: 0 0 0 1px white;
  }
  .rating {
    padding: 5px 8px;
    gap: 4px;
    right: 7px;
  }
  .saved {
    font-size: 12px;
    gap: 3px;
    padding: 5px 7px;
    inset: auto auto 7px 6px;
  }
  .meta {
    column-gap: 8px;
  }
  .tile--single {
    flex-direction: column;
    gap: 18px;
    text-align: center;
    padding: 24px 12px;
  }
  .tile--single .poster {
    width: 165px;
  }
  .tile--single .caption {
    min-height: calc(2 * 18px * 1.2 + 7px + 0.82rem * 1.36);
  }
  .tile--single .caption :deep(.skel) {
    margin-inline: auto;
  }
  .tile--single strong {
    font-size: 18px;
  }
  .tile--single .meta {
    justify-content: center;
    margin-top: 7px;
  }
}
</style>
