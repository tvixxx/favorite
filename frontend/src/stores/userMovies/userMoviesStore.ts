import { defineStore } from "pinia";
import { useMoviesStore } from "@/stores/movies/moviesStore";
import { useUserListsStore } from "@/stores/userLists/userListsStore";
import { computed, ref, shallowRef } from "vue";
import { FETCH_METHOD, useFetch } from "@/composable";
import { getDefaultLoaderDelayTime } from "@/constants";
import { isSuccessStatus } from "@/utils";
import { isAxiosError } from "axios";
import {
  createAbortableRequestGuard,
  createRequestGuard,
} from "@/utils/requestGuard";
import { buildUserSearchParams } from "./build-user-search-params";
import type {
  UserMovie,
  UserMovieApiResponse,
  UserMoviesAnalytics,
  UserMoviesFilters,
  UserMoviesStats,
} from "@/stores/movies/types";
import {
  mapUserMovieFromApi,
  mapUserMoviesFromApi,
} from "@/stores/movies/utils";

export const useUserMoviesStore = defineStore("userMovies", () => {
  const userMovies = ref<UserMovie[]>([]);
  const membershipChange = shallowRef<{
    userId: string;
    movieId: string;
    added: boolean;
  } | null>(null);
  const isLoaded = ref<boolean>(false);
  const loadPhase = shallowRef<"idle" | "loading" | "refreshing" | "appending">(
    "idle"
  );
  const isLoading = computed(
    () => loadPhase.value === "loading" || loadPhase.value === "refreshing"
  );
  const isLoadingMore = computed(() => loadPhase.value === "appending");
  const totalCount = ref(0);
  const isError = ref<string | null>(null);

  const searchResults = ref<UserMovie[]>([]);
  const searchQuery = ref<string>("");
  const isSearching = ref<boolean>(false);

  const filters = ref<UserMoviesFilters>({});

  const queryRequests = createAbortableRequestGuard();
  const detailRequests = createRequestGuard();
  const statsRequests = createRequestGuard();
  const analyticsRequests = createRequestGuard();
  let sessionRevision = 0;
  let loadedQueryKey = "";
  let freshUntil = 0;
  let statsOwner = "";
  let statsFreshUntil = 0;

  const currentPage = ref(1);
  // Порция догрузки: 20 = 4 полных ряда сетки на десктопе (5 карточек в ряд)
  const pageSize = ref(20);

  const stats = ref<UserMoviesStats | null>(null);
  const isStatsLoading = ref<boolean>(false);
  const isStatsError = ref<string | null>(null);
  const analytics = ref<UserMoviesAnalytics | null>(null);
  const isAnalyticsLoading = ref<boolean>(false);
  const isAnalyticsError = ref<string | null>(null);

  const currentList = computed(() => {
    // Текстовый поиск хранится отдельно: пока в сторе есть q — показываем searchResults.
    // Иначе загруженные страницы коллекции, включая фильтры без поиска.
    if (searchQuery.value.trim()) {
      return searchResults.value;
    }

    return userMovies.value;
  });

  // Догрузка: показываем все порции до текущей включительно («Показать ещё»)
  const visibleUserMovies = computed(() => currentList.value);

  const hasMoreUserMovies = computed(
    () => currentList.value.length < totalCount.value
  );

  const totalPages = computed(() => {
    return Math.ceil(totalCount.value / pageSize.value);
  });

  const favoriteUserMovies = computed(() =>
    userMovies.value.filter((um) => um.isFavorite)
  );

  const seeLaterUserMovies = computed(() =>
    userMovies.value.filter((um) => um.seeLater)
  );

  const hasActiveFilters = computed(() => {
    return (
      !!searchQuery.value ||
      !!filters.value.genres?.length ||
      !!filters.value.countryCodes?.length ||
      filters.value.personalRateMin !== undefined ||
      filters.value.personalRateMax !== undefined ||
      !!filters.value.publishDateFrom ||
      !!filters.value.publishDateTo ||
      filters.value.isFavorite !== undefined ||
      filters.value.seeLater !== undefined ||
      !!filters.value.watchStatus ||
      filters.value.isSerial !== undefined
    );
  });

  const isRefreshing = computed(() => loadPhase.value === "refreshing");
  const setLoading = (value: boolean, refreshing = isLoaded.value): void => {
    loadPhase.value = value ? (refreshing ? "refreshing" : "loading") : "idle";
  };

  const setError = (errorText: string | null) => {
    isError.value = errorText;
  };

  const setUserMovies = (items: UserMovie[], total = items.length): void => {
    userMovies.value = items;
    totalCount.value = total;
    isLoaded.value = true;
  };

  const setCurrentPage = (page: number) => {
    currentPage.value = page;
  };

  const setPageSize = (size: number) => {
    pageSize.value = size;
    currentPage.value = 1;
  };

  const setFilters = (newFilters: UserMoviesFilters) => {
    if (JSON.stringify(filters.value) !== JSON.stringify(newFilters)) {
      queryRequests.invalidate();
      isLoaded.value = false;
    }

    filters.value = newFilters;
  };

  const clearSearch = () => {
    queryRequests.invalidate();
    setLoading(false);
    setError(null);
    searchQuery.value = "";
    searchResults.value = [];
    isSearching.value = false;
  };

  const requestPage = async (
    userId: string,
    query: string,
    append = false
  ): Promise<void> => {
    if (!userId?.trim()) {
      return;
    }

    const isCurrent = queryRequests.begin();

    searchQuery.value = query;
    isSearching.value = !!query;

    const params = buildUserSearchParams(filters.value, query || undefined);

    params.set("limit", String(pageSize.value));

    const queryKey = `${userId}?${params.toString()}`;
    const samePage =
      isLoaded.value &&
      loadedQueryKey === queryKey &&
      currentList.value.length > 0;

    if (append) loadPhase.value = "appending";
    else setLoading(true, samePage);
    if (!append) setError(null);
    try {
      params.set("offset", String(append ? currentList.value.length : 0));

      params.set("view", "cards");

      const queryString = params.toString();
      const endpoint = `/users/${userId}/movies/page${
        queryString ? `?${queryString}` : ""
      }`;

      const { data, status } = await useFetch<{
        items: UserMovieApiResponse[];
        total: number;
      }>(endpoint, {
        signal: queryRequests.signal,
        method: FETCH_METHOD.get,
      });

      if (!isCurrent()) return;

      if (
        status !== 200 ||
        !Array.isArray(data.items) ||
        !Number.isSafeInteger(data.total) ||
        data.total < 0
      ) {
        throw new Error("Ошибка загрузки фильмов");
      }

      const incoming = mapUserMoviesFromApi(data.items);
      const loadedIds = new Set(currentList.value.map((row) => row.movieId));

      if (
        append &&
        (data.total !== totalCount.value ||
          incoming.some((row) => loadedIds.has(row.movieId)))
      ) {
        await requestPage(userId, query);

        return;
      }

      if (
        (!incoming.length &&
          data.total > (append ? currentList.value.length : 0)) ||
        new Set(incoming.map((row) => row.movieId)).size !== incoming.length
      ) {
        throw new Error("Некорректная страница коллекции");
      }

      const items = append ? [...currentList.value, ...incoming] : incoming;

      if (query) searchResults.value = items;
      else setUserMovies(items, data.total);
      totalCount.value = data.total;
      currentPage.value = append ? currentPage.value + 1 : 1;
      isLoaded.value = true;
      loadedQueryKey = queryKey;
      if (!append) freshUntil = Date.now() + 120000;
    } catch (err) {
      if (!isCurrent()) return;
      if (!append) setError("Ошибка загрузки фильмов");
      throw err;
    } finally {
      if (isCurrent()) {
        loadPhase.value = "idle";
        isSearching.value = false;
      }
    }
  };

  const fetchUserMovies = (userId: string): Promise<void> =>
    requestPage(userId, "");
  const ensureUserMovies = async (userId: string): Promise<void> => {
    const params = buildUserSearchParams(
      filters.value,
      searchQuery.value.trim() || undefined
    );

    params.set("limit", String(pageSize.value));
    if (
      isLoaded.value &&
      !isError.value &&
      loadedQueryKey === `${userId}?${params.toString()}` &&
      Date.now() < freshUntil
    )
      return;
    await requestPage(userId, searchQuery.value.trim());
  };

  const searchUserMovies = (userId: string, query: string): Promise<void> =>
    requestPage(userId, query.trim());
  const loadMore = async (userId: string): Promise<void> => {
    if (
      isLoadingMore.value ||
      isLoading.value ||
      !isLoaded.value ||
      !hasMoreUserMovies.value
    )
      return;

    return requestPage(userId, searchQuery.value.trim(), true);
  };

  const fetchUserMoviesStats = async (userId: string) => {
    if (!userId?.trim()) {
      return;
    }

    if (statsOwner !== userId) {
      stats.value = null;
      statsOwner = userId;
    }

    if (stats.value && !isStatsError.value && Date.now() < statsFreshUntil)
      return;

    const isCurrent = statsRequests.begin();

    isStatsLoading.value = true;
    isStatsError.value = null;

    try {
      const { data, status } = await useFetch<UserMoviesStats>(
        `/users/${userId}/movies/stats`
      );

      if (!isCurrent()) return;

      if (status !== 200) {
        throw new Error("Ошибка загрузки статистики");
      }

      stats.value = data;
      statsFreshUntil = Date.now() + 120000;
    } catch (err) {
      if (!isCurrent()) return;
      isStatsError.value = "Ошибка загрузки статистики";
      throw err;
    } finally {
      if (isCurrent()) isStatsLoading.value = false;
    }
  };

  const fetchUserMoviesAnalytics = async (userId: string) => {
    if (!userId?.trim()) {
      return;
    }

    const isCurrent = analyticsRequests.begin();

    isAnalyticsLoading.value = true;
    isAnalyticsError.value = null;

    const start = Date.now();

    try {
      const { data, status } = await useFetch<UserMoviesAnalytics>(
        `/users/${userId}/movies/analytics`
      );

      if (!isCurrent()) return;

      if (status !== 200) {
        throw new Error("Ошибка загрузки аналитики");
      }

      analytics.value = data;
    } catch (err) {
      if (!isCurrent()) return;
      isAnalyticsError.value = "Ошибка загрузки аналитики";
      throw err;
    } finally {
      setTimeout(() => {
        if (isCurrent()) isAnalyticsLoading.value = false;
      }, getDefaultLoaderDelayTime(start));
    }
  };

  const refreshDerivedData = async (userId: string): Promise<void> => {
    statsRequests.invalidate();
    analyticsRequests.invalidate();
    stats.value = null;
    analytics.value = null;
    await fetchUserMoviesStats(userId).catch(() => undefined);
  };

  const refreshAfterImport = async (userId: string): Promise<void> => {
    useMoviesStore().invalidateCatalog();
    freshUntil = 0;
    await Promise.allSettled([
      requestPage(userId, searchQuery.value.trim()),
      refreshDerivedData(userId),
    ]);
  };

  const addUserMovie = async (
    userId: string,
    movieId: string,
    data: Partial<UserMovie>
  ) => {
    if (!userId?.trim()) {
      throw new Error("Не указан пользователь");
    }

    const requestRevision = sessionRevision;
    const response = await useFetch<UserMovieApiResponse>(
      `/users/${userId}/movies`,
      {
        method: FETCH_METHOD.post,
        data: {
          ...data,
          movieId,
        },
      }
    );

    if (requestRevision !== sessionRevision)
      throw new Error("Сессия изменилась");

    if (response?.data && isSuccessStatus(response.status)) {
      freshUntil = 0;
      useMoviesStore().invalidateCatalog();

      const userMovie = mapUserMovieFromApi(response.data);

      membershipChange.value = { userId, movieId, added: true };
      if (isLoaded.value) {
        await requestPage(userId, searchQuery.value.trim()).catch(
          () => undefined
        );
      } else {
        queryRequests.invalidate();
        userMovies.value = [
          userMovie,
          ...userMovies.value.filter((item) => item.movieId !== movieId),
        ];
      }

      await refreshDerivedData(userId);

      return userMovie;
    } else {
      throw new Error("Не удалось добавить фильм");
    }
  };

  const updateUserMovie = async (
    userId: string,
    movieId: string,
    data: Partial<UserMovie> & { expectedUpdatedAt?: string }
  ) => {
    if (!userId?.trim()) {
      throw new Error("Не указан пользователь");
    }

    const requestRevision = sessionRevision;
    const response = await useFetch<UserMovieApiResponse>(
      `/users/${userId}/movies/${movieId}`,
      {
        method: FETCH_METHOD.patch,
        data,
      }
    );

    if (requestRevision !== sessionRevision)
      throw new Error("Сессия изменилась");

    if (isSuccessStatus(response.status)) {
      const updatedUserMovie = mapUserMovieFromApi(response.data);

      userMovies.value = userMovies.value.map((um) =>
        um.movieId === movieId ? updatedUserMovie : um
      );

      searchResults.value = searchResults.value.map((um) =>
        um.movieId === movieId ? updatedUserMovie : um
      );

      const staysVisible =
        !!data.expectedUpdatedAt &&
        (!filters.value.watchStatus ||
          filters.value.watchStatus === updatedUserMovie.watchStatus) &&
        currentList.value.some((entry) => entry.movieId === movieId);

      if (
        !staysVisible &&
        isLoaded.value &&
        (hasActiveFilters.value || searchQuery.value)
      ) {
        await requestPage(userId, searchQuery.value.trim()).catch(
          () => undefined
        );
      }

      await refreshDerivedData(userId);

      return updatedUserMovie;
    } else {
      throw new Error("Не удалось обновить фильм");
    }
  };

  const rateUserMovie = async (
    userId: string,
    movieId: string,
    personalRate: number,
    reviewText: string,
    isSpoiler?: boolean
  ): Promise<UserMovie> => {
    const requestRevision = sessionRevision;
    const response = await useFetch<UserMovieApiResponse>(
      `/users/${userId}/movies/${movieId}/rating`,
      {
        method: FETCH_METHOD.patch,
        data: { personalRate, reviewText, isSpoiler },
      }
    );

    if (requestRevision !== sessionRevision)
      throw new Error("Сессия изменилась");
    if (!isSuccessStatus(response.status))
      throw new Error("Не удалось сохранить оценку");
    analyticsRequests.invalidate();
    analytics.value = null;

    const updated = mapUserMovieFromApi(response.data);

    userMovies.value = userMovies.value.map((item) =>
      item.movieId === movieId ? updated : item
    );

    searchResults.value = searchResults.value.map((item) =>
      item.movieId === movieId ? updated : item
    );

    if (isLoaded.value && (hasActiveFilters.value || searchQuery.value)) {
      await requestPage(userId, searchQuery.value.trim()).catch(
        () => undefined
      );
    }

    return updated;
  };

  const fetchUserMovieById = async (
    userId: string,
    movieId: string
  ): Promise<UserMovie | null> => {
    if (!userId?.trim()) {
      return null;
    }

    const isCurrent = detailRequests.begin();

    try {
      const { data, status } = await useFetch<UserMovieApiResponse>(
        `/users/${userId}/movies/${movieId}`,
        {
          method: FETCH_METHOD.get,
        }
      );

      if (!isCurrent()) return null;

      if (status === 404) {
        forgetMissingMovie(movieId);

        return null;
      }

      if (status !== 200 || !data) throw new Error("Ошибка загрузки фильма");

      const mapped = mapUserMovieFromApi(data);

      if (userMovies.value.some((um) => um.movieId === mapped.movieId)) {
        userMovies.value = userMovies.value.map((item) =>
          item.movieId === mapped.movieId ? mapped : item
        );
      }

      return mapped;
    } catch (error) {
      if (!isCurrent()) return null;
      if (isAxiosError(error) && error.response?.status === 404) {
        forgetMissingMovie(movieId);

        return null;
      }

      throw error;
    }
  };

  function forgetMissingMovie(movieId: string): void {
    queryRequests.invalidate();
    if (currentList.value.some((item) => item.movieId === movieId))
      totalCount.value = Math.max(0, totalCount.value - 1);
    userMovies.value = userMovies.value.filter(
      (item) => item.movieId !== movieId
    );

    searchResults.value = searchResults.value.filter(
      (item) => item.movieId !== movieId
    );

    isLoaded.value = false;
    setLoading(false);
    isSearching.value = false;
    statsRequests.invalidate();
    isStatsLoading.value = false;
    stats.value = null;
    analytics.value = null;
  }

  const removeUserMovie = async (userId: string, movieId: string) => {
    if (!userId?.trim()) {
      throw new Error("Не указан пользователь");
    }

    const requestRevision = sessionRevision;
    const response = await useFetch<string>(
      `/users/${userId}/movies/${movieId}`,
      {
        method: FETCH_METHOD.delete,
      }
    );

    if (requestRevision !== sessionRevision)
      throw new Error("Сессия изменилась");

    if (isSuccessStatus(response.status)) {
      membershipChange.value = { userId, movieId, added: false };

      const wasVisible = currentList.value.some(
        (item) => item.movieId === movieId
      );

      userMovies.value = userMovies.value.filter(
        (um) => um.movieId !== movieId
      );

      searchResults.value = searchResults.value.filter(
        (um) => um.movieId !== movieId
      );

      if (wasVisible) totalCount.value = Math.max(0, totalCount.value - 1);
      useMoviesStore().invalidateCatalog();
      useUserListsStore().resetSession();
      await refreshDerivedData(userId);
    } else {
      throw new Error("Не удалось удалить фильм");
    }
  };

  const removeFromSearchResults = (movieId: string) => {
    searchResults.value = searchResults.value.filter(
      (um) => um.movieId !== movieId
    );
  };

  const resetSession = () => {
    freshUntil = 0;
    loadedQueryKey = "";
    statsOwner = "";
    statsFreshUntil = 0;
    sessionRevision++;
    membershipChange.value = null;
    queryRequests.invalidate();
    detailRequests.invalidate();
    statsRequests.invalidate();
    analyticsRequests.invalidate();
    userMovies.value = [];
    isLoaded.value = false;
    loadPhase.value = "idle";
    totalCount.value = 0;
    isError.value = null;
    searchResults.value = [];
    searchQuery.value = "";
    isSearching.value = false;
    filters.value = {};
    currentPage.value = 1;
    pageSize.value = 20;
    stats.value = null;
    isStatsLoading.value = false;
    isStatsError.value = null;
    analytics.value = null;
    isAnalyticsLoading.value = false;
    isAnalyticsError.value = null;
  };

  return {
    userMovies,
    membershipChange,
    isLoaded,
    isRefreshing,
    isLoading,
    isLoadingMore,
    totalCount,
    isError,
    searchResults,
    searchQuery,
    isSearching,
    filters,
    currentPage,
    pageSize,
    stats,
    isStatsLoading,
    isStatsError,
    analytics,
    isAnalyticsLoading,
    isAnalyticsError,

    currentList,
    visibleUserMovies,
    hasMoreUserMovies,
    totalPages,
    favoriteUserMovies,
    seeLaterUserMovies,
    hasActiveFilters,

    setLoading,
    setError,
    setUserMovies,
    setCurrentPage,
    setPageSize,
    setFilters,
    clearSearch,
    fetchUserMovies,
    ensureUserMovies,
    loadMore,
    searchUserMovies,
    fetchUserMoviesStats,
    fetchUserMoviesAnalytics,
    refreshAfterImport,
    addUserMovie,
    updateUserMovie,
    rateUserMovie,
    removeUserMovie,
    fetchUserMovieById,
    removeFromSearchResults,
    resetSession,
  };
});
