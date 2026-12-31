<script setup lang="ts">
import { ref } from "vue";
import { useDebouncedSearch } from "@/composable/useDebouncedSearch";
import {
  clearedCatalogFacets,
  useCatalogFacets,
} from "@/composable/useCatalogFacets";

import BaseIcon from "@/components/BaseIcon/BaseIcon.vue";
import FiltersSheet from "@/components/MoviesFiltersPanel/FiltersSheet.vue";
import FiltersActiveTags from "@/components/MoviesFiltersPanel/FiltersActiveTags.vue";
import GenreFilter from "@/components/Genres/GenreFilter.vue";
import CountryFilter from "@/components/Countries/CountryFilter.vue";
import PeriodChips from "@/components/Filters/PeriodChips.vue";
import { useMoviesStore } from "@/stores";
import type { MoviesFilters } from "@/stores/movies/types";
import ContentKindFilter from "@/components/ContentType/ContentKindFilter.vue";

const props = defineProps<{
  lockedActorIds?: string[];
  /** Сколько произведений сейчас показано — число в кнопке «Показать» */
  resultCount?: number;
}>();

const moviesStore = useMoviesStore();

const {
  selectedGenres,
  selectedCountries,
  publishDateRange,
  tags: activeTags,
  count: advancedCount,
  removeTag,
} = useCatalogFacets(() => moviesStore.filters, updateFilters);
const isDrawerOpen = ref(false);

const runFetch = (): void => {
  void moviesStore.fetchMovies(moviesStore.searchQuery).catch(() => {
    // Ошибка уже отражена в состоянии каталога с кнопкой повторной загрузки.
  });
};

function updateFilters(patch: MoviesFilters): void {
  moviesStore.setFilters({
    ...moviesStore.filters,
    ...patch,
    ...(props.lockedActorIds?.length ? { actorIds: props.lockedActorIds } : {}),
  });

  moviesStore.setCurrentPage(1);
  runFetch();
}

function setMissingOnly(value: boolean): void {
  if (value === !!moviesStore.filters.missingOnly) return;

  const next = { ...moviesStore.filters };

  if (value) next.missingOnly = true;
  else delete next.missingOnly;
  moviesStore.setFilters(next);
  moviesStore.setCurrentPage(1);
  runFetch();
}

const resetAdvanced = (): void => updateFilters(clearedCatalogFacets);

const triggerSearch = (q: string): void => {
  moviesStore.setCurrentPage(1);

  if (q) {
    void moviesStore.findMovie(q).catch(() => {});
  } else {
    moviesStore.clearSearch();
    runFetch();
  }
};

const { searchValue, onSearchInput, onSearchEnter } = useDebouncedSearch(
  () => moviesStore.searchQuery,
  triggerSearch
);
</script>

<template>
  <div class="catalog-filters" data-tour="catalog-filters">
    <div class="catalog-filters__row section-tools">
      <div
        class="catalog-filters__membership section-tabs"
        role="group"
        aria-label="Наличие в коллекции"
      >
        <button
          type="button"
          :aria-pressed="!moviesStore.filters.missingOnly"
          @click="setMissingOnly(false)"
        >
          Все
        </button>
        <button
          data-test="missing-only"
          type="button"
          :aria-pressed="!!moviesStore.filters.missingOnly"
          @click="setMissingOnly(true)"
        >
          Нет в коллекции<span
            v-if="moviesStore.missingTotal != null"
            class="section-count"
            :title="String(moviesStore.missingTotal)"
          >
            {{ moviesStore.missingTotal.toLocaleString("ru-RU") }}</span
          >
        </button>
      </div>
      <div class="section-fields">
        <label class="catalog-filters__search section-search">
          <BaseIcon
            name="ph:magnifying-glass"
            :width="20"
            :height="20"
            class="catalog-filters__search-icon"
          />
          <input
            v-model="searchValue"
            type="search"
            maxlength="200"
            aria-label="Поиск в каталоге"
            placeholder="Фильм или сериал"
            @input="onSearchInput"
            @keydown.enter="onSearchEnter"
          />
        </label>
        <button
          type="button"
          class="catalog-filters__toggle section-option"
          :class="{ 'catalog-filters__toggle--active': advancedCount > 0 }"
          aria-label="Фильтры"
          @click="isDrawerOpen = true"
        >
          <BaseIcon name="ph:sliders-horizontal" :width="19" :height="19" />
          <span class="catalog-filters__toggle-text option-text">Фильтры</span>
          <span
            v-if="advancedCount"
            class="catalog-filters__badge filter-badge"
            >{{ advancedCount }}</span
          >
        </button>
      </div>
    </div>
    <FiltersActiveTags
      :tags="activeTags"
      @remove="removeTag"
      @reset="resetAdvanced"
    />

    <FiltersSheet
      v-model="isDrawerOpen"
      :active-count="advancedCount"
      :result-count="resultCount"
      @reset="resetAdvanced"
    >
      <GenreFilter v-model="selectedGenres" />
      <ContentKindFilter
        :content-kind="moviesStore.filters.contentKind"
        :is-serial="moviesStore.filters.isSerial"
        show-format
        @change="updateFilters"
      />
      <CountryFilter v-model="selectedCountries" />
      <PeriodChips v-model="publishDateRange" />
    </FiltersSheet>
  </div>
</template>

<style lang="scss" scoped>
.catalog-filters {
  width: 100%;
  min-width: 0;
}
</style>
