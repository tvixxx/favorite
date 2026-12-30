import { computed, onScopeDispose, shallowRef } from "vue";
import { FETCH_METHOD, useFetch } from "@/composable";
import { isSuccessStatus } from "@/utils";
import { createAbortableRequestGuard } from "@/utils/requestGuard";

export const LEADERBOARD_PAGE_SIZE = 20;

export interface LeaderboardPage<T> {
  items: T[];
  total: number;
  limit: number;
  offset: number;
}

export function useLeaderboardPage<T, Page extends LeaderboardPage<T>>(
  endpoint: "top-users" | "top-movies",
  filters: () => URLSearchParams
) {
  const pageSize = LEADERBOARD_PAGE_SIZE;
  const page = shallowRef<Page | null>(null);
  const pendingPage = shallowRef<number | null>(null);
  const failedPage = shallowRef<number | null>(null);
  const requests = createAbortableRequestGuard();
  const items = computed<T[]>(() => page.value?.items ?? []);
  const total = computed(() => page.value?.total ?? 0);
  const offset = computed(() => page.value?.offset ?? 0);
  const currentPage = computed(() => Math.floor(offset.value / pageSize) + 1);
  const isLoading = computed(() => pendingPage.value !== null);
  const isError = computed(() =>
    failedPage.value === null ? null : "Не удалось загрузить рейтинг"
  );

  function cancel(retryPending = false): void {
    if (retryPending && pendingPage.value !== null)
      failedPage.value = pendingPage.value;
    requests.invalidate();
    pendingPage.value = null;
  }

  function reset(): void {
    cancel();
    page.value = null;
    failedPage.value = null;
  }

  async function setPage(number: number): Promise<boolean> {
    if (!Number.isSafeInteger(number) || number < 1) return false;

    const current = requests.begin();
    const params = filters();

    params.set("limit", String(pageSize));
    params.set("offset", String((number - 1) * pageSize));
    pendingPage.value = number;
    failedPage.value = null;
    try {
      const { data, status } = await useFetch<Page>(
        `/leaderboard/${endpoint}?${params}`,
        { method: FETCH_METHOD.get, signal: requests.signal }
      );

      if (!current()) return false;
      if (
        !isSuccessStatus(status) ||
        !Array.isArray(data?.items) ||
        !Number.isSafeInteger(data.total) ||
        data.total < 0 ||
        data.offset !== (number - 1) * pageSize ||
        data.items.length >
          Math.max(0, Math.min(pageSize, data.total - data.offset)) ||
        data.items.some((item) => !item || typeof item !== "object") ||
        (data.items.length === 0 && data.offset < data.total)
      )
        throw new Error("Ошибка загрузки рейтинга");

      // Рейтинг мог сократиться, пока пользователь выбирал страницу.
      const last = Math.max(1, Math.ceil(data.total / pageSize));

      if (number > last && !data.items.length) return setPage(last);

      page.value = data;

      return true;
    } catch {
      if (current()) failedPage.value = number;

      return false;
    } finally {
      if (current()) pendingPage.value = null;
    }
  }

  const reload = () => setPage(currentPage.value);
  const retry = () => setPage(failedPage.value ?? currentPage.value);

  onScopeDispose(cancel);

  return {
    page,
    pageSize,
    items,
    total,
    offset,
    currentPage,
    isLoading,
    isError,
    pendingPage,
    failedPage,
    setPage,
    retry,
    reload,
    cancel,
    reset,
  };
}
