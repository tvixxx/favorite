import { defineStore } from "pinia";
import { computed, ref, shallowRef } from "vue";
import { getDefaultLoaderDelayTime, MOVIES_ENDPOINTS } from "@/constants";
import { isSuccessStatus } from "@/utils";
import { FETCH_METHOD, useFetch } from "@/composable";
import {
  ERROR_FETCH_MOVIES_STATS_TEXT,
  ERROR_FETCH_MOVIES_TEXT,
} from "@/state/constants";
import type {
  Movie,
  MoviesStats,
  MovieApiResponse,
  MoviesFilters,
  CreateMoviePayload,
} from "@/stores/movies/types";
import { MOVIE_STORE_NAME } from "@/stores/movies/constants";
import { createRequestGuard } from "@/utils/requestGuard";
import {
  buildSearchParams,
  mapMovieFromApi,
  mapMoviesFromApi,
} from "@/stores/movies/utils";

interface MoviesPage {
  missingTotal?: number;
  items: MovieApiResponse[];
  total: number;
  limit: number;
  offset: number;
}

export const useMoviesStore = defineStore(MOVIE_STORE_NAME, () => {
  const moviesList = ref<Movie[]>([]);
  const isMoviesLoaded = ref<boolean>(false);
  const loadPhase = shallowRef<"idle" | "loading" | "refreshing" | "appending">(
    "idle"
  );
  const isMoviesLoading = computed(
    () => loadPhase.value === "loading" || loadPhase.value === "refreshing"
  );
  const isMoviesError = ref<string | null>(null);
  const totalMovies = ref(0);
  const missingTotal = ref<number | null>(null);
  const isLoadingMore = computed(() => loadPhase.value === "appending");
  const loadMoreError = ref<string | null>(null);
  const nextOffset = ref(0);

  const searchResults = ref<Movie[]>([]);
  const searchQuery = ref<string>("");
  const isSearching = ref<boolean>(false);

  const filters = ref<MoviesFilters>({});

  const currentMovie = ref<Movie | null>(null);
  const isMovieLoading = ref(false);
  const isMovieError = ref<string | null>(null);
  const currentPage = ref(1);
  // Порция догрузки: 20 = 4 полных ряда сетки на десктопе (5 карточек в ряд)
  const pageSize = ref(20);

  const moviesStats = ref<MoviesStats | null>(null);
  const isMoviesStatsLoading = ref<boolean>(false);
  const isMoviesStatsError = ref<string | null>(null);
  const queryRequests = createRequestGuard();
  const detailRequests = createRequestGuard();
  const statsRequests = createRequestGuard();
  let loadedQueryKey = "";
  let freshUntil = 0;

  const setCurrentPage = (page: number) => {
    currentPage.value = page;
  };

  const setLoadingMovies = (value: boolean) => {
    loadPhase.value = value
      ? isMoviesLoaded.value
        ? "refreshing"
        : "loading"
      : "idle";
  };

  const setErrorMovies = (errorText: string | null) => {
    isMoviesError.value = errorText;
  };

  const setMovies = (items: Movie[]): void => {
    moviesList.value = items;
    isMoviesLoaded.value = true;
  };

  const setMoviesStats = (stats: MoviesStats): void => {
    moviesStats.value = stats;
  };

  const setMoviesStatsLoading = (isLoading: boolean): void => {
    isMoviesStatsLoading.value = isLoading;
  };

  const setMoviesStatsError = (error: string | null): void => {
    isMoviesStatsError.value = error;
  };

  const setLoadingMovie = (value: boolean) => {
    isMovieLoading.value = value;
  };

  const setErrorMovie = (errorText: string | null) => {
    isMovieError.value = errorText;
  };

  const setCurrentMovie = (item: Movie | null): void => {
    if (!item) {
      detailRequests.invalidate();
      setLoadingMovie(false);
      setErrorMovie(null);
    }

    currentMovie.value = item;
  };

  const setFilters = (newFilters: MoviesFilters) => {
    if (JSON.stringify(filters.value) !== JSON.stringify(newFilters)) {
      queryRequests.invalidate();
      if (isLoadingMore.value) loadPhase.value = "idle";
      isMoviesLoaded.value = false;
    }

    filters.value = newFilters;
  };

  const currentMoviesList = computed(() => {
    if (searchQuery.value.trim()) {
      return searchResults.value;
    }

    return moviesList.value;
  });

  const visibleMovies = computed(() => currentMoviesList.value);

  const hasMoreMovies = computed(() => nextOffset.value < totalMovies.value);

  const hasActiveFilters = computed(() => {
    return (
      !!searchQuery.value ||
      !!filters.value.missingOnly ||
      !!filters.value.contentKind ||
      filters.value.isSerial !== undefined ||
      !!filters.value.genres?.length ||
      !!filters.value.countryCodes?.length ||
      !!filters.value.publishDateFrom ||
      !!filters.value.publishDateTo ||
      !!filters.value.actorIds?.length
    );
  });

  const createMovie = async (movieData: CreateMoviePayload): Promise<Movie> => {
    const response = await useFetch<MovieApiResponse>(MOVIES_ENDPOINTS, {
      method: FETCH_METHOD.post,
      data: movieData,
    });

    if (response?.data && isSuccessStatus(response.status)) {
      const movie = mapMovieFromApi(response.data);

      moviesList.value = [
        movie,
        ...moviesList.value.filter((item) => item.id !== movie.id),
      ];

      moviesStats.value = null;
      freshUntil = 0;

      return movie;
    } else {
      throw new Error("Не удалось создать фильм");
    }
  };

  const clearSearch = () => {
    queryRequests.invalidate();
    setLoadingMovies(false);
    setErrorMovies(null);
    searchQuery.value = "";
    searchResults.value = [];
    isSearching.value = false;
    loadMoreError.value = null;
  };

  const fetchMovies = async (query = "", append = false): Promise<void> => {
    if (
      append &&
      (isMoviesLoading.value || isLoadingMore.value || !hasMoreMovies.value)
    ) {
      return;
    }

    const isCurrent = queryRequests.begin();

    query = query.trim();
    searchQuery.value = query;
    isSearching.value = !append && !!query;
    if (append) loadPhase.value = "appending";
    loadMoreError.value = null;

    if (!append) {
      currentPage.value = 1;
      nextOffset.value = 0;
      totalMovies.value = 0;
      missingTotal.value = null;
      setLoadingMovies(true);
    }

    setErrorMovies(null);

    const start = Date.now();

    try {
      const params = buildSearchParams(filters.value, query);

      params.set("limit", String(pageSize.value));

      const queryKey = params.toString();

      params.set("offset", String(append ? nextOffset.value : 0));

      const endpoint = `${MOVIES_ENDPOINTS}/page?${params.toString()}`;
      const { data, status } = await useFetch<MoviesPage>(endpoint, {
        method: FETCH_METHOD.get,
      });

      if (!isCurrent()) {
        return;
      }

      if (status !== 200) {
        throw new Error(ERROR_FETCH_MOVIES_TEXT);
      }

      const incoming = mapMoviesFromApi(data.items);
      // Между запросами каталог может пополниться, поэтому не дублируем карточки.
      const items = append
        ? [
            ...new Map(
              [...currentMoviesList.value, ...incoming].map((item) => [
                item.id,
                item,
              ])
            ).values(),
          ]
        : incoming;

      nextOffset.value = data.items.length
        ? data.offset + data.items.length
        : data.total;

      totalMovies.value = data.total;
      missingTotal.value = data.missingTotal ?? null;
      loadedQueryKey = queryKey;
      if (!append) freshUntil = Date.now() + 120000;

      if (query) {
        searchResults.value = items;
      } else {
        setMovies(items);
      }

      if (append) {
        currentPage.value += 1;
      }
    } catch (err) {
      if (!isCurrent()) {
        return;
      }

      if (append) {
        loadMoreError.value = "Не удалось загрузить ещё. Попробуйте повторить.";
      } else {
        setErrorMovies(ERROR_FETCH_MOVIES_TEXT);
      }

      throw err;
    } finally {
      if (append) {
        if (isCurrent()) {
          loadPhase.value = "idle";
        }
      } else {
        setTimeout(() => {
          if (isCurrent()) {
            setLoadingMovies(false);
            isSearching.value = false;
          }
        }, getDefaultLoaderDelayTime(start));
      }
    }
  };

  const loadMoreMovies = (): Promise<void> =>
    fetchMovies(searchQuery.value, true);

  const ensureMovies = async (): Promise<void> => {
    const params = buildSearchParams(filters.value, searchQuery.value.trim());

    params.set("limit", String(pageSize.value));
    if (
      isMoviesLoaded.value &&
      !isMoviesError.value &&
      loadedQueryKey === params.toString() &&
      Date.now() < freshUntil
    )
      return;
    await fetchMovies(searchQuery.value);
  };

  const findMovie = (query: string) => fetchMovies(query);

  const fetchMoviesStats = async () => {
    const isCurrent = statsRequests.begin();

    setMoviesStatsLoading(true);
    setMoviesStatsError(null);

    const start = Date.now();

    try {
      const { data, status } = await useFetch<MoviesStats>(
        `${MOVIES_ENDPOINTS}/stats`
      );

      if (!isCurrent()) return;

      if (status !== 200) {
        throw new Error(ERROR_FETCH_MOVIES_STATS_TEXT);
      }

      setMoviesStats(data);
    } catch (err) {
      if (!isCurrent()) return;
      setMoviesStatsError(ERROR_FETCH_MOVIES_STATS_TEXT);
      throw err;
    } finally {
      setTimeout(() => {
        if (isCurrent()) setMoviesStatsLoading(false);
      }, getDefaultLoaderDelayTime(start));
    }
  };

  const getMovieDetail = async (movieId: string | null) => {
    if (!movieId) {
      return;
    }

    const isCurrent = detailRequests.begin();

    if (currentMovie.value?.id !== movieId) currentMovie.value = null;

    setLoadingMovie(true);
    setErrorMovie(null);

    const start = Date.now();

    try {
      const { data, status } = await useFetch<MovieApiResponse>(
        `${MOVIES_ENDPOINTS}/${movieId}`,
        {
          method: FETCH_METHOD.get,
        }
      );

      if (!isCurrent()) return;

      if (status !== 200) {
        throw new Error("Ошибка загрузки фильма");
      }

      setCurrentMovie(mapMovieFromApi(data));
    } catch (error) {
      if (!isCurrent()) return;
      setErrorMovie("Ошибка загрузки фильма");
      throw error;
    } finally {
      setTimeout(() => {
        if (isCurrent()) setLoadingMovie(false);
      }, getDefaultLoaderDelayTime(start));
    }
  };

  function invalidateCatalog(): void {
    freshUntil = 0;
  }

  function resetSession(): void {
    clearSearch();
    invalidateCatalog();
    setCurrentMovie(null);
    moviesList.value = [];
    totalMovies.value = 0;
    missingTotal.value = null;
    filters.value = {};
    isMoviesLoaded.value = false;
    nextOffset.value = 0;
    currentPage.value = 1;
    loadedQueryKey = "";
  }

  return {
    resetSession,
    invalidateCatalog,
    missingTotal,
    moviesList,
    isMoviesLoaded,
    isMoviesLoading,
    isMoviesError,
    totalMovies,
    isLoadingMore,
    loadMoreError,
    loadMoreMovies,
    searchResults,
    currentPage,
    pageSize,
    currentMoviesList,
    visibleMovies,
    hasMoreMovies,

    currentMovie,
    isMovieLoading,
    isMovieError,

    moviesStats,
    isMoviesStatsLoading,
    isMoviesStatsError,

    setCurrentMovie,
    setCurrentPage,
    getMovieDetail,

    fetchMovies,
    ensureMovies,

    fetchMoviesStats,

    createMovie,

    findMovie,
    clearSearch,
    searchQuery,
    isSearching,

    filters,
    setFilters,
    hasActiveFilters,
  };
});
