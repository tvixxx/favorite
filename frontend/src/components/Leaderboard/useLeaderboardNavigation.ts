import {
  computed,
  nextTick,
  onBeforeUnmount,
  shallowRef,
  watch,
  type Ref,
} from "vue";
import { useFetch } from "@/composable";
import { useOnline } from "@vueuse/core";
import { useMainStore } from "@/state/state";
import { useUserMoviesStore } from "@/stores/userMovies/userMoviesStore";
import {
  useLeaderboardMoviesStore,
  useLeaderboardStore,
} from "@/stores/leaderboard";
import { pageForRank } from "./ranking";

type Sizes = { users: number; movies: number; hasMore?: boolean };

export function useLeaderboardNavigation(
  films: Ref<boolean>,
  results: Readonly<Ref<HTMLElement | null>>
) {
  const session = useMainStore();
  const users = useLeaderboardStore();
  const movies = useLeaderboardMoviesStore();
  const active = computed(() => (films.value ? movies : users));
  const online = useOnline();
  const userId = computed(() => session.userData?.id);
  const collection = useUserMoviesStore();
  const sizes = shallowRef<Sizes>();
  const showPager = computed(() => {
    const hint = sizes.value;

    if (users.page && movies.page)
      return users.total > users.pageSize || movies.total > movies.pageSize;
    if (active.value.total > active.value.pageSize || !hint) return true;

    return (
      hint.hasMore ?? Math.max(hint.users, hint.movies) >= active.value.pageSize
    );
  });
  const previewSize = computed(() => {
    const n = sizes.value?.[films.value ? "movies" : "users"];

    return n && Number.isInteger(n) && n > 0
      ? Math.min(n, active.value.pageSize)
      : active.value.pageSize;
  });
  let seeking = false;

  // Запрос ограничен первой страницей. Ошибка подсказки не блокирует сам рейтинг.
  watch(
    [userId, online],
    async ([owner, connected], _, cleanup) => {
      if (!owner || !connected) return;

      const controller = new AbortController();

      cleanup(() => controller.abort());

      const response = await useFetch<Sizes>("/leaderboard/first-page-sizes", {
        signal: controller.signal,
      }).catch(() => null);

      if (!controller.signal.aborted) sizes.value = response?.data;
    },
    { immediate: true }
  );

  function reset(): void {
    users.reset();
    movies.reset();
    sizes.value = undefined;
    seeking = false;
  }

  watch([userId, () => session.sessionRevision], reset, { flush: "sync" });
  onBeforeUnmount(reset);

  watch(
    [active, userId],
    ([store, owner], _, cleanup) => {
      seeking = false;
      cleanup(() => store.cancel());
      if (!owner || !online.value) return;
      if (store.currentPage !== 1) store.reset();
      void store.reload();
    },
    { immediate: true }
  );

  watch(
    () => collection.membershipChange,
    (change) => {
      if (!change || change.userId !== userId.value) return;
      if (films.value) users.reset();
      else {
        movies.reset();
        if (online.value) void users.retry();
      }
    }
  );

  watch(online, (connected) => {
    if (!connected) active.value.cancel(true);
    else if (userId.value) void retry();
  });

  async function navigate(page: number, mine = false): Promise<void> {
    const store = active.value;

    if (store.isLoading || !userId.value) return;
    seeking = mine;
    if (
      page !== store.currentPage ||
      (store.failedPage !== null && !mine) ||
      !store.page
    ) {
      if (!(await store.setPage(page)) || store !== active.value) return;
    }

    // Между ответами участник мог переместиться на другую страницу.
    if (mine && store === users && users.myRank) {
      const current = pageForRank(users.myRank, users.pageSize);

      if (current !== users.currentPage && !(await users.setPage(current)))
        return;
    }

    await nextTick();
    if (store !== active.value || !results.value) return;
    seeking = false;

    const target = mine
      ? results.value.querySelector<HTMLElement>("[data-mine]")
      : null;

    if (target) {
      target.focus({ preventScroll: true });
      target.scrollIntoView({
        block: "center",
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "instant"
          : "smooth",
      });
    } else {
      window.scrollTo({ top: 0, behavior: "instant" });
      results.value.focus({ preventScroll: true });
    }
  }

  function goToMe(): void {
    if (users.myRank)
      void navigate(pageForRank(users.myRank, users.pageSize), true);
  }

  async function retry(): Promise<void> {
    const store = active.value;

    if (store.isLoading || !userId.value) return;
    if (store.failedPage !== null && store.failedPage !== store.currentPage)
      await navigate(store.failedPage, seeking);
    else await store.retry();
  }

  return {
    users,
    movies,
    active,
    online,
    userId,
    previewSize,
    showPager,
    navigate,
    goToMe,
    retry,
  };
}
