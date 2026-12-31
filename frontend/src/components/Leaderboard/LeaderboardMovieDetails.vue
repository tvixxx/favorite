<script setup lang="ts">
import { computed } from "vue";
import type { Movie } from "@/stores/movies/types";
import type { LeaderboardMovieRow } from "@/stores/leaderboard";
import { GenreLabels } from "@/components/Genres/constants/genres.constants";
import MoviePoster from "@/components/MoviePoster/MoviePoster.vue";
import SkeletonBar from "@/components/Skeleton/SkeletonBar.vue";
import BaseIcon from "@/components/BaseIcon/BaseIcon.vue";
import { contentTypeLabel } from "@/utils/content-kind";
import { formatYear } from "@/utils";
import { rating, votes } from "./ranking";

const props = defineProps<{
  row: LeaderboardMovieRow;
  movie: Movie | null;
  loading: boolean;
}>();
const score = computed(() => rating(props.row));
const genres = computed(() =>
  props.movie?.genres?.map((g) => GenreLabels[g] ?? g).join(", ")
);
</script>

<template>
  <div
    class="summary"
    :aria-busy="loading"
    :aria-label="loading ? 'Загрузка карточки' : undefined"
  >
    <div class="hero">
      <div class="cover">
        <SkeletonBar v-if="loading" height="100%" radius="0" />
        <MoviePoster
          v-else
          :src="movie?.imageUrl || row.posterUrl"
          :seed="row.movieId"
          :title="row.title"
          priority
        />
      </div>
      <div class="main">
        <h3 :title="row.title">{{ row.title }}</h3>
        <p class="meta">
          <span v-if="row.publishDate">{{ formatYear(row.publishDate) }}</span
          ><span>{{ contentTypeLabel(row) }}</span>
        </p>
        <div class="score">
          <template v-if="score">
            <BaseIcon name="ph:star-fill" :width="24" :height="24" />{{ score }}
            <span>{{ votes(row.ratingsCount) }}</span>
          </template>
          <span v-else>Без оценок</span>
        </div>
        <p class="genres">
          <SkeletonBar v-if="loading" width="70%" height="16px" />
          <template v-else>{{ genres }}</template>
        </p>
      </div>
    </div>
    <div class="plot">
      <h4>Сюжет</h4>
      <div v-if="loading" class="lines" aria-hidden="true">
        <SkeletonBar
          v-for="i in 3"
          :key="i"
          :width="i === 3 ? '68%' : '100%'"
          height="15px"
        />
      </div>
      <p v-else>{{ movie?.description?.trim() || "Описания пока нет." }}</p>
    </div>
  </div>
</template>

<style lang="scss" scoped>
@use "@/styles/media" as *;

.summary {
  padding: 6px 0 24px;
  overflow-wrap: anywhere;
}
.hero {
  display: grid;
  grid-template-columns: 31% minmax(0, 1fr);
  gap: 24px;
}
.cover {
  aspect-ratio: 2/3;
  width: 100%;
  align-self: start;
  border-radius: 16px;
  box-shadow: var(--fv-shadow-card);
  overflow: hidden;
}
.main h3 {
  display: -webkit-box;
  overflow: hidden;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  margin: 0;
  color: inherit;
  font: 700 24px/1.2 var(--fv-font-display);
}
.meta,
.genres,
.plot p {
  font: 400 16px/1.55 var(--fv-font-ui);
  margin: 10px 0;
  color: var(--fv-color-text-secondary);
}
.genres {
  min-height: 1lh;
  display: grid;
  align-items: center;
}
.meta,
.score {
  display: flex;
  align-items: center;
  gap: 4px 16px;
  flex-wrap: wrap;
}
.score {
  gap: 6px;
  margin: 16px 0;
  font-size: 22px;
  font-weight: 700;
}
.score svg {
  color: var(--fv-color-warning);
}
.score span {
  font-size: 15px;
  color: var(--fv-color-text-secondary);
  font-weight: 400;
}
.plot {
  margin-top: 25px;
}
.plot h4 {
  font: 700 18px/1.36 var(--fv-font-ui);
  margin: 0;
  color: inherit;
}
.plot p {
  margin: 7px 0 0;
  white-space: pre-line;
}
.lines {
  display: grid;
  gap: 9px;
  margin-top: 12px;
}
@include mediaMax($tablet - 0.02px) {
  .hero {
    grid-template-columns: 33% minmax(0, 1fr);
    gap: 14px;
  }
  .main h3 {
    font-size: 18px;
  }
  .meta,
  .genres,
  .plot p {
    font-size: 14px;
  }
  .score {
    margin: 8px 0;
    font-size: 19px;
  }
  .score span {
    font-size: 13px;
  }
  .plot {
    margin-top: 14px;
  }
}
</style>
