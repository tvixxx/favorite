import { defineStore } from "pinia";
import { computed, ref, shallowRef } from "vue";
import type { Dayjs } from "dayjs";
import { releaseMonthBound } from "@/utils/releaseDate";
import type { Genre } from "@/components/Genres/constants/genres.constants";
import type { ContentKind } from "@/utils/content-kind";
import { useLeaderboardPage, type LeaderboardPage } from "./useLeaderboardPage";

export type LeaderboardMovieSortBy =
  | "avgPersonalRate"
  | "ratingsCount"
  | "title"
  | "publishDate";

export type LeaderboardMovieSortOrder = "asc" | "desc";

export interface LeaderboardMovieRow {
  contentKind?: ContentKind | null;
  rank: number;
  movieId: string;
  title: string;
  isSerial: boolean;
  publishDate: string | null;
  posterUrl: string | null;
  avgPersonalRate: number | null;
  ratingsCount: number;
  inCollection: boolean;
}

export interface LeaderboardTopMoviesResponse
  extends LeaderboardPage<LeaderboardMovieRow> {
  collectionCount: number;
}

export const useLeaderboardMoviesStore = defineStore(
  "leaderboardMovies",
  () => {
    const sortBy = shallowRef<LeaderboardMovieSortBy>("avgPersonalRate");
    const sortOrder = shallowRef<LeaderboardMovieSortOrder>("desc");
    const selectedGenres = ref<Genre[]>([]);
    const selectedCountries = ref<string[]>([]);
    const publishDateRange = ref<[Dayjs, Dayjs] | null>(null);
    const actorIds = ref<string[]>([]);
    const personalRateRange = ref<[number, number]>([0, 10]);

    function buildQuery(): URLSearchParams {
      const params = new URLSearchParams();

      params.set("sortBy", sortBy.value);
      params.set("sortOrder", sortOrder.value);
      params.set("personalRateMin", String(personalRateRange.value[0]));
      params.set("personalRateMax", String(personalRateRange.value[1]));
      for (const g of selectedGenres.value) {
        params.append("genres", g);
      }

      for (const c of selectedCountries.value) {
        params.append("countryCodes", c);
      }

      for (const id of actorIds.value) {
        params.append("actorIds", id);
      }

      if (publishDateRange.value?.[0]) {
        params.set(
          "publishDateFrom",
          releaseMonthBound(publishDateRange.value[0], "from")
        );
      }

      if (publishDateRange.value?.[1]) {
        params.set(
          "publishDateTo",
          releaseMonthBound(publishDateRange.value[1], "to")
        );
      }

      return params;
    }

    const ranking = useLeaderboardPage<
      LeaderboardMovieRow,
      LeaderboardTopMoviesResponse
    >("top-movies", buildQuery);
    const collectionCount = computed(
      () => ranking.page.value?.collectionCount ?? 0
    );

    function syncMembership(movieId: string, added: boolean): void {
      const page = ranking.page.value;
      const item = page?.items.find((row) => row.movieId === movieId);

      if (!page || !item || item.inCollection === added) return;
      if (ranking.pendingPage.value === ranking.currentPage.value)
        ranking.cancel();
      ranking.page.value = {
        ...page,
        collectionCount: Math.max(0, page.collectionCount + (added ? 1 : -1)),
        items: page.items.map((row) =>
          row === item ? { ...row, inCollection: added } : row
        ),
      };
    }

    async function setSort(
      by: LeaderboardMovieSortBy,
      order: LeaderboardMovieSortOrder
    ): Promise<void> {
      sortBy.value = by;
      sortOrder.value = order;
      await refreshFromStart();
    }

    const clearFilters = () => {
      selectedGenres.value = [];
      selectedCountries.value = [];
      publishDateRange.value = null;
      actorIds.value = [];
      personalRateRange.value = [0, 10];
    };

    async function refreshFromStart(): Promise<void> {
      ranking.reset();
      await ranking.setPage(1);
    }

    return {
      ...ranking,
      sortBy,
      sortOrder,
      selectedGenres,
      selectedCountries,
      publishDateRange,
      actorIds,
      personalRateRange,
      collectionCount,
      syncMembership,
      fetchTopMovies: ranking.reload,
      setSort,
      clearFilters,
      refreshFromStart,
    };
  }
);
