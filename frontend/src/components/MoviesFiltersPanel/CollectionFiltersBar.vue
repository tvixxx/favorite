<script setup lang="ts">
import { computed, ref } from "vue";
import { useDebouncedSearch } from "@/composable/useDebouncedSearch";
import {
  clearedCatalogFacets,
  useCatalogFacets,
} from "@/composable/useCatalogFacets";
import dayjs from "dayjs";
import { releaseDateInput } from "@/utils/releaseDate";

import BaseIcon from "@/components/BaseIcon/BaseIcon.vue";
import FiltersSheet from "@/components/MoviesFiltersPanel/FiltersSheet.vue";
import FiltersActiveTags, {
  type FilterTag,
} from "@/components/MoviesFiltersPanel/FiltersActiveTags.vue";
import GenreFilter from "@/components/Genres/GenreFilter.vue";
import CountryFilter from "@/components/Countries/CountryFilter.vue";
import PeriodChips from "@/components/Filters/PeriodChips.vue";
import RateFilter from "@/components/Filters/RateFilter.vue";
import {
  type UserMoviesFilters,
  type UserMoviesStats,
  WatchStatus,
} from "@/stores";
import ContentKindFilter from "@/components/ContentType/ContentKindFilter.vue";

const props = withDefaults(
  defineProps<{
    searchHandler: (value: string) => Promise<void>;
    filters?: UserMoviesFilters;
    searchQuery?: string;
    /** Показывать статус-пилюли (коллекция — да; избранное — нет) */
    showStatus?: boolean;
    stats?: Pick<
      UserMoviesStats,
      "totalMovies" | "totalWatching" | "totalSeeLater" | "totalCompleted"
    > | null;
    searchPlaceholder?: string;
    /** Сколько произведений сейчас показано — число в кнопке «Показать» */
    resultCount?: number;
  }>(),
  {
    showStatus: true,
    searchPlaceholder: "Поиск по коллекции",
    filters: () => ({}),
    searchQuery: "",
  }
);

const emit = defineEmits<{
  "update:filters": [filters: UserMoviesFilters];
}>();

// Статус-пилюли (эталон): watchStatus WATCHING/COMPLETED + seeLater для «Буду смотреть»
type StatusKey = "all" | "watching" | "later" | "watched";

const STATUSES: { key: StatusKey; label: string }[] = [
  { key: "all", label: "Все" },
  { key: "watching", label: "Смотрю" },
  { key: "later", label: "Позже" },
  { key: "watched", label: "Просмотрено" },
];

const counts = computed(() => ({
  all: props.stats?.totalMovies?.toLocaleString("ru-RU") ?? "—",
  watching: props.stats?.totalWatching?.toLocaleString("ru-RU") ?? "—",
  later: props.stats?.totalSeeLater?.toLocaleString("ru-RU") ?? "—",
  watched: props.stats?.totalCompleted?.toLocaleString("ru-RU") ?? "—",
}));

const DEFAULT_RATE: [number, number] = [0, 10];

const activeStatus = computed<StatusKey>(() =>
  props.filters.seeLater
    ? "later"
    : props.filters.watchStatus === WatchStatus.WATCHING
    ? "watching"
    : props.filters.watchStatus === WatchStatus.COMPLETED
    ? "watched"
    : "all"
);
const {
  selectedGenres,
  selectedCountries,
  publishDateRange,
  tags: facetTags,
  count: facetCount,
  removeTag: removeFacetTag,
} = useCatalogFacets(() => props.filters, updateFilters);
const rateRange = computed<[number, number]>({
  get: (): [number, number] => [
    props.filters.personalRateMin ?? 0,
    props.filters.personalRateMax ?? 10,
  ],
  set: ([min, max]) =>
    updateFilters({
      personalRateMin: min > 0 ? min : undefined,
      personalRateMax: max < 10 ? max : undefined,
    }),
});
const isDrawerOpen = ref(false);

const rateActive = computed(
  () => rateRange.value[0] > 0 || rateRange.value[1] < 10
);

const advancedCount = computed(
  () => facetCount.value + Number(rateActive.value)
);

// Пресеты (эталон): один клик выставляет типовую комбинацию фильтров
type PresetKey = "high-rate" | "fresh" | "later";

const PRESETS: { key: PresetKey; label: string }[] = [
  { key: "high-rate", label: "Высокий рейтинг" },
  { key: "fresh", label: "Новинки 2020+" },
  { key: "later", label: "Буду смотреть" },
];

const FRESH_FROM_YEAR = 2020;
const HIGH_RATE_MIN = 7;

const activePreset = computed<PresetKey | null>(() => {
  if (activeStatus.value === "later") {
    return "later";
  }

  if (rateRange.value[0] === HIGH_RATE_MIN && rateRange.value[1] === 10) {
    return "high-rate";
  }

  const from = publishDateRange.value?.[0];

  if (from && dayjs(from).year() === FRESH_FROM_YEAR) {
    return "fresh";
  }

  return null;
});

const togglePreset = (key: PresetKey): void => {
  const isActive = activePreset.value === key;

  if (key === "later") {
    setStatus(isActive ? "all" : "later");

    return;
  }

  if (key === "high-rate") {
    rateRange.value = isActive ? [...DEFAULT_RATE] : [HIGH_RATE_MIN, 10];

    return;
  }

  publishDateRange.value = isActive
    ? null
    : [
        dayjs(`${FRESH_FROM_YEAR}-01-01`),
        releaseDateInput(new Date().toISOString()),
      ];
};

const activeTags = computed<FilterTag[]>(() =>
  rateActive.value
    ? [
        ...facetTags.value,
        {
          key: "rate",
          label: `Оценка ${rateRange.value[0]}–${rateRange.value[1]}`,
        },
      ]
    : facetTags.value
);

const removeTag = (key: string): void => {
  if (key === "rate") rateRange.value = [...DEFAULT_RATE];
  else removeFacetTag(key);
};

function updateFilters(patch: UserMoviesFilters): void {
  emit("update:filters", { ...props.filters, ...patch });
}

const setStatus = (key: StatusKey): void => {
  if (activeStatus.value === key) {
    return;
  }

  updateFilters({
    watchStatus:
      key === "watching"
        ? WatchStatus.WATCHING
        : key === "watched"
        ? WatchStatus.COMPLETED
        : undefined,
    seeLater: key === "later" ? true : undefined,
  });
};

const resetAdvanced = (): void => {
  updateFilters({
    ...clearedCatalogFacets,
    personalRateMin: undefined,
    personalRateMax: undefined,
  });
};

const { searchValue, onSearchInput, onSearchEnter } = useDebouncedSearch(
  () => props.searchQuery,
  (query) => props.searchHandler(query)
);
</script>

<template>
  <div class="collection-filters" data-tour="collection-filters">
    <div class="collection-filters__row section-tools">
      <div
        v-if="showStatus"
        class="collection-filters__statuses section-tabs"
        aria-label="Статус просмотра"
        role="group"
      >
        <button
          v-for="s in STATUSES"
          :key="s.key"
          type="button"
          class="collection-filters__status"
          :class="{
            'collection-filters__status--active': activeStatus === s.key,
          }"
          @click="setStatus(s.key)"
          :aria-pressed="activeStatus === s.key"
        >
          {{ s.label
          }}<span
            v-if="stats !== undefined"
            class="section-count"
            :title="counts[s.key]"
            :aria-hidden="!stats || undefined"
            >{{ counts[s.key] }}</span
          >
        </button>
      </div>
      <div class="section-fields">
        <label class="collection-filters__search section-search">
          <BaseIcon
            name="ph:magnifying-glass"
            :width="20"
            :height="20"
            class="collection-filters__search-icon"
          />
          <input
            v-model="searchValue"
            type="search"
            maxlength="200"
            :placeholder="searchPlaceholder"
            :aria-label="searchPlaceholder"
            @input="onSearchInput"
            @keydown.enter="onSearchEnter"
          />
        </label>
        <button
          type="button"
          class="collection-filters__toggle section-option"
          :class="{ 'collection-filters__toggle--active': advancedCount > 0 }"
          aria-label="Фильтры"
          @click="isDrawerOpen = true"
        >
          <BaseIcon name="ph:sliders-horizontal" :width="19" :height="19" />
          <span class="collection-filters__toggle-text option-text"
            >Фильтры</span
          >
          <span
            v-if="advancedCount"
            class="collection-filters__badge filter-badge"
            >{{ advancedCount }}</span
          >
        </button>
        <slot />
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
        :content-kind="props.filters.contentKind"
        @change="updateFilters"
      />
      <CountryFilter v-model="selectedCountries" />
      <PeriodChips v-model="publishDateRange" />

      <div class="collection-filters__presets">
        <span class="collection-filters__presets-label">Быстрый выбор</span>
        <div class="collection-filters__presets-row">
          <button
            v-for="preset in PRESETS"
            :key="preset.key"
            type="button"
            class="collection-filters__preset"
            :class="{
              'collection-filters__preset--active': activePreset === preset.key,
            }"
            @click="togglePreset(preset.key)"
          >
            {{ preset.label }}
          </button>
        </div>
      </div>

      <RateFilter v-model="rateRange" />
    </FiltersSheet>
  </div>
</template>

<style lang="scss" scoped>
.collection-filters {
  width: 100%;
  min-width: 0;
  &__presets {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  &__presets-label {
    font-size: 13px;
    font-weight: 500;
    color: var(--fv-color-text-secondary);
  }

  &__presets-row {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  &__preset {
    height: 36px;
    padding: 0 16px;
    border: 1px solid var(--fv-color-border);
    border-radius: 999px;
    background: var(--fv-color-bg-primary);
    color: var(--fv-color-text-primary);
    font: inherit;
    font-size: 14px;
    font-weight: 500;
    cursor: pointer;

    &:hover:not(&--active) {
      background: var(--fv-color-bg-secondary);
    }

    &--active {
      background: var(--fv-color-text-primary);
      border-color: transparent;
      color: var(--fv-color-bg-primary);
    }
  }
}
</style>
