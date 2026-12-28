<script lang="ts" setup>
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { useRouter } from "vue-router";
import { message } from "ant-design-vue";

import PosterGridSkeleton from "@/components/Skeleton/PosterGridSkeleton.vue";
import StateBlock, {
  type StateAction,
} from "@/components/StateBlock/StateBlock.vue";
import { STATE_PRESETS } from "@/components/StateBlock/stateBlockPresets";
import CatalogFiltersBar from "@/components/MoviesFiltersPanel/CatalogFiltersBar.vue";
import AppBackButton from "@/components/AppBackButton/AppBackButton.vue";
import CatalogMoviePreviewModal from "@/components/Catalog/CatalogMoviePreviewModal.vue";
import LoadMoreButton from "@/components/LoadMoreButton/LoadMoreButton.vue";
import MovieCard from "@/components/MovieCard/MovieCard.vue";
import { trackGrid } from "@/router/gridHistory";
import { FALLBACK_IMAGE_URL } from "@/constants/movies";
import { ERROR_FETCH_MOVIES_TEXT } from "@/state/constants";
import { formatAverageRating, movieCardMeta, movieCardTitle } from "@/utils";
import { useMoviesStore } from "@/stores";
import { useMainStore } from "@/state/state";
import type { Movie } from "@/stores/movies/types";

const props = defineProps<{
  actorId?: string;
}>();

const router = useRouter();
const moviesStore = useMoviesStore();
const mainStore = useMainStore();
const grid = trackGrid(
  router,
  mainStore,
  () => {
    moviesStore.clearSearch();
    moviesStore.setFilters({});
    moviesStore.setCurrentPage(1);
  },
  () => moviesStore.visibleMovies.length
);

function applyActorFilter(): void {
  if (props.actorId) {
    moviesStore.setFilters({
      ...moviesStore.filters,
      actorIds: [props.actorId],
    });
  } else {
    const next = { ...moviesStore.filters };

    delete next.actorIds;
    moviesStore.setFilters(next);
  }
}

const imageErrors = ref<Set<string>>(new Set());

const previewOpen = ref(false);
const previewMovieId = ref<string | null>(null);

const totalMovies = computed(() => moviesStore.totalMovies);

// Догрузка вместо страниц (спека new-9): порция = pageSize
const restCount = computed(() =>
  Math.max(0, totalMovies.value - moviesStore.visibleMovies.length)
);

const showMore = async (): Promise<void> => {
  try {
    await moviesStore.loadMoreMovies();
  } catch {
    message.error("Не удалось загрузить ещё. Попробуйте повторить.");
  }
};

const hasMovies = computed(() => totalMovies.value !== 0);
const showPaginator = computed(
  () =>
    !!totalMovies.value &&
    totalMovies.value > 0 &&
    !moviesStore.isMoviesError &&
    !moviesStore.isMoviesLoading
);
const showSkeleton = computed(
  () => moviesStore.isMoviesLoading && !moviesStore.isRefreshing
);

const catalogEmptyState = computed(() => {
  const query = moviesStore.searchQuery?.trim();

  if (moviesStore.filters.missingOnly && moviesStore.missingTotal === 0) {
    return {
      ...STATE_PRESETS.catalogSearchEmpty,
      title: "Новых совпадений нет",
      description: "Покажите и те произведения, которые уже есть в коллекции.",
      actions: [
        {
          label: "Показать все",
          kind: "secondary" as const,
          onClick: () => {
            const next = { ...moviesStore.filters };

            delete next.missingOnly;
            moviesStore.setFilters(next);
            void repeatFetch();
          },
        },
      ],
    };
  }

  if (moviesStore.hasActiveFilters) {
    const resetAction: StateAction = {
      label: "Сбросить фильтры",
      icon: "ph:arrow-counter-clockwise",
      kind: "secondary",
      onClick: () => void resetCatalogFilters(),
    };

    return {
      ...STATE_PRESETS.catalogSearchEmpty,
      description: query
        ? `По запросу «${query}» ничего не найдено. Проверьте написание или измените фильтры.`
        : STATE_PRESETS.catalogSearchEmpty.description,
      actions: [resetAction],
    };
  }

  if (props.actorId) {
    return {
      ...STATE_PRESETS.catalogEmpty,
      title: "Нет фильмов с этим актёром",
      description: "В каталоге пока нет фильмов с выбранным актёром.",
      actions: [] as StateAction[],
    };
  }

  return { ...STATE_PRESETS.catalogEmpty, actions: [] as StateAction[] };
});

const getPosterSrc = (item: Movie) => {
  return imageErrors.value.has(item.id)
    ? FALLBACK_IMAGE_URL
    : item.imageThumbnailUrl || item.imageUrl || FALLBACK_IMAGE_URL;
};

const handleImageError = (movieId: string) => {
  imageErrors.value.add(movieId);
};

const ratingLabel = (m: Movie) => formatAverageRating(m.averageRating);

function openPreview(movieId: string) {
  if (props.actorId) {
    void router.push({
      path: `/detail/${movieId}`,
      query: { libActor: props.actorId },
    });

    return;
  }

  previewMovieId.value = movieId;
  previewOpen.value = true;
}

watch(previewOpen, (open) => {
  if (!open) {
    previewMovieId.value = null;
  }
});

watch(
  () => moviesStore.searchQuery,
  () => {
    moviesStore.setCurrentPage(1);
  }
);

watch(
  () => props.actorId,
  async () => {
    applyActorFilter();

    try {
      await moviesStore.ensureMovies();
      await grid.restore(showMore);
    } catch {
      message.error(ERROR_FETCH_MOVIES_TEXT);
    }
  },
  { immediate: true }
);

onBeforeUnmount(grid.leave);

const repeatFetch = async (): Promise<void> => {
  try {
    await moviesStore.fetchMovies(moviesStore.searchQuery);
  } catch {
    message.error(ERROR_FETCH_MOVIES_TEXT);
  }
};

function syncMembership(id: string, added: boolean): void {
  const item = moviesStore.visibleMovies.find((entry) => entry.id === id);

  if (!item || item.inCollection === added) return;
  if (moviesStore.filters.missingOnly || item.inCollection === undefined) {
    void repeatFetch();

    return;
  }

  item.inCollection = added;
  if (moviesStore.missingTotal !== null)
    moviesStore.missingTotal = Math.max(
      0,
      moviesStore.missingTotal + (added ? -1 : 1)
    );
}

async function resetCatalogFilters(): Promise<void> {
  moviesStore.clearSearch();

  if (props.actorId) {
    moviesStore.setFilters({ actorIds: [props.actorId] });
  } else {
    moviesStore.setFilters({});
  }

  moviesStore.setCurrentPage(1);

  try {
    await moviesStore.fetchMovies();
  } catch {
    message.error(ERROR_FETCH_MOVIES_TEXT);
  }
}
</script>

<template>
  <div
    class="catalog-page"
    :aria-busy="showSkeleton || moviesStore.isMoviesLoading"
  >
    <div class="catalog-page__content">
      <div v-if="actorId" class="catalog-page__back-wrap">
        <AppBackButton
          label="К списку актёров"
          mode="replace"
          :fallback="{ path: '/library/actors' }"
        />
      </div>
      <CatalogFiltersBar
        :locked-actor-ids="actorId ? [actorId] : undefined"
        :result-count="totalMovies"
      />

      <StateBlock
        v-if="moviesStore.isMoviesError"
        data-tour="catalog-empty"
        v-bind="STATE_PRESETS.catalogError"
        :actions="[
          {
            label: 'Повторить',
            icon: 'ph:arrow-clockwise',
            kind: 'primary',
            onClick: repeatFetch,
          },
        ]"
      />

      <PosterGridSkeleton v-else-if="showSkeleton" :count="12" />

      <StateBlock
        v-else-if="!hasMovies"
        v-bind="catalogEmptyState"
        data-tour="catalog-empty"
      />

      <div v-else class="catalog-page__grid" data-tour="catalog-grid">
        <MovieCard
          v-for="(item, index) in moviesStore.visibleMovies"
          :priority="index === 0"
          :key="item.id"
          :movie-id="item.id"
          :poster-src="getPosterSrc(item)"
          :title="movieCardTitle(item)"
          :meta="movieCardMeta(item)"
          :rate="ratingLabel(item)"
          addable
          :in-collection="item.inCollection"
          @open="openPreview(item.id)"
          @add="openPreview(item.id)"
          @poster-error="handleImageError(item.id)"
        />
      </div>

      <div
        v-if="showPaginator && moviesStore.hasMoreMovies"
        class="catalog-page__more"
      >
        <LoadMoreButton
          :count="restCount"
          :loading="moviesStore.isLoadingMore"
          :label="
            moviesStore.loadMoreError ? 'Повторить загрузку' : 'Показать ещё'
          "
          @load-more="showMore"
        />
      </div>
    </div>

    <CatalogMoviePreviewModal
      v-if="!actorId"
      v-model="previewOpen"
      :movie-id="previewMovieId"
      @membership="syncMembership"
    />
  </div>
</template>

<style lang="scss" scoped>
@use "../../styles/media" as *;
@use "@/styles/layout" as *;
@use "@/styles/card" as *;
@use "@/styles/antd-overrides" as *;

.catalog-page {
  width: 100%;
  display: flex;
  flex-direction: column;
  overflow-x: hidden;

  &__content {
    @include pageContentContainer;
  }

  &__back-wrap {
    align-self: stretch;
    width: 100%;
    max-width: var(--fv-layout-max-width);

    :deep(.app-back-btn) {
      margin: 0 0 0.75rem;
    }
  }

  &__grid {
    @include cardsGrid;

    @include mediaMax($tablet) {
      margin-bottom: 0;
    }
  }

  // Догрузка: кнопка «Показать ещё» по центру под сеткой
  &__more {
    display: flex;
    justify-content: center;
    margin-top: 8px;
    padding: 8px 0 32px;

    @include mediaMax($tablet) {
      padding-bottom: 0;
    }
  }

  &__empty-state {
    min-height: 300px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    text-align: center;
    color: var(--fv-color-text-secondary);
    width: 100%;

    @include antEmptyTypography;
  }

  &__empty-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    justify-content: center;
    margin-top: 1.25rem;
  }
}
</style>
