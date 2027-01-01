<script setup lang="ts">
import { computed } from "vue";
import type { Movie } from "@/stores/movies/types";
import type { LeaderboardMovieRow } from "@/stores/leaderboard";
import { GenreLabels } from "@/components/Genres/constants/genres.constants";
import CatalogPreviewHero from "@/components/Catalog/CatalogPreviewHero.vue";
import SkeletonBar from "@/components/Skeleton/SkeletonBar.vue";
import { votes } from "./ranking";

const props = defineProps<{
  row: LeaderboardMovieRow;
  movie: Movie | null;
  loading: boolean;
}>();

const preview = computed(() => ({
  id: props.row.movieId,
  title: props.row.title,
  isSerial: props.row.isSerial,
  contentKind: props.row.contentKind,
  publishDate: props.row.publishDate,
  imageUrl: props.movie?.imageUrl || props.row.posterUrl || "",
  averageRating: props.row.ratingsCount ? props.row.avgPersonalRate : null,
}));
</script>
<template>
  <div
    class="summary"
    :aria-busy="loading"
    :aria-label="loading ? 'Загрузка карточки' : undefined"
  >
    <CatalogPreviewHero
      :movie="loading ? null : preview"
      compact
      :loading="loading"
      :score-source="'В топе, ' + votes(row.ratingsCount)"
    />
    <div class="plot">
      <div v-if="movie?.genres?.length" class="genres">
        <span v-for="genre in movie.genres" :key="genre">{{
          GenreLabels[genre] ?? genre
        }}</span>
      </div>
      <h3>Сюжет</h3>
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
<style scoped lang="scss">
.plot {
  padding: var(--preview-gap) var(--preview-pad);
  overflow-wrap: anywhere;
  h3 {
    margin: 0;
    color: inherit;
    font: 500 17px/1.26 var(--fv-font-display);
  }
  p {
    font: 400 15px/1.55 var(--fv-font-ui);
    margin: 8px 0 0;
    white-space: pre-line;
  }
}
.genres {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 16px;
  span {
    padding: 5px 9px;
    border-radius: 20px;
    font: 500 12px/18px var(--fv-font-ui);
    background: var(--fv-color-bg-secondary);
  }
}
.lines {
  display: grid;
  gap: 10px;
  margin-top: 12px;
}
</style>
