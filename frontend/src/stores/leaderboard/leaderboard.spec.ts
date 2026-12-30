import {
  createPinia,
  disposePinia,
  getActivePinia,
  setActivePinia,
} from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useLeaderboardStore } from "./leaderboardStore";
import { useLeaderboardMoviesStore } from "./leaderboardMoviesStore";

const mocks = vi.hoisted(() => ({ fetch: vi.fn() }));

vi.mock("@/composable", () => ({
  useFetch: mocks.fetch,
  FETCH_METHOD: { get: "GET" },
}));

describe("Переключение страниц рейтинга", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    mocks.fetch.mockReset();
  });

  afterEach(() => disposePinia(getActivePinia()!));

  it("после обрыва связи повторяет прерванную страницу, игнорируя ответ первого запроса", async () => {
    const store = useLeaderboardStore();
    let finish!: (response: unknown) => void;

    mocks.fetch
      .mockReturnValueOnce(
        new Promise((resolve) => {
          finish = resolve;
        })
      )
      .mockResolvedValueOnce({
        status: 200,
        data: { items: [{ rank: 21 }], total: 21, offset: 20 },
      });

    const pending = store.setPage(2);

    store.cancel(true);
    await store.retry();
    finish({ status: 503 });
    await pending;
    expect(mocks.fetch.mock.calls[1][0]).toContain("offset=20");
    expect(store.currentPage).toBe(2);
    expect(store.failedPage).toBeNull();
  });

  it("отбрасывает запоздалый ответ с личным местом после выхода", async () => {
    const store = useLeaderboardStore();
    let finish!: (response: unknown) => void;

    mocks.fetch.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      })
    );

    const pending = store.fetchTopUsers();

    store.reset();
    finish({
      status: 200,
      data: { items: [{ userId: "old" }], total: 40, offset: 0, myRank: 32 },
    });

    await pending;
    expect(store.items).toEqual([]);
    expect(store.myRank).toBeUndefined();
    expect(store.isLoading).toBe(false);
    expect(store.failedPage).toBeNull();
  });

  it("возвращает последнюю существующую страницу, если рейтинг сократился", async () => {
    const store = useLeaderboardStore();

    mocks.fetch
      .mockResolvedValueOnce({
        status: 200,
        data: { items: [], total: 21, offset: 40 },
      })
      .mockResolvedValueOnce({
        status: 200,
        data: { items: [{ rank: 21 }], total: 21, offset: 20, myRank: null },
      });

    await store.setPage(3);
    expect(mocks.fetch.mock.calls[1][0]).toContain("offset=20");
    expect(store.items[0].rank).toBe(21);
    expect(store.myRank).toBeNull();
    expect(store.currentPage).toBe(2);
  });

  it("сохраняет список и личное место при неудачном обновлении той же страницы", async () => {
    const store = useLeaderboardStore();

    mocks.fetch
      .mockResolvedValueOnce({
        status: 200,
        data: { items: [{ rank: 1 }], total: 48721, offset: 0, myRank: 18426 },
      })
      .mockResolvedValueOnce({ status: 503 });

    await store.fetchTopUsers();
    await store.fetchTopUsers();
    expect(store.failedPage).toBe(1);
    expect(store.total).toBe(48721);
    expect(store.items[0].rank).toBe(1);
    expect(store.myRank).toBe(18426);
  });

  it.each(["users", "movies"])(
    "при сбое %s оставляет открытую страницу и повторяет именно неудавшийся переход",
    async (kind) => {
      const store =
        kind === "users" ? useLeaderboardStore() : useLeaderboardMoviesStore();
      const row = { rank: 1, userId: "first", movieId: "first" };

      mocks.fetch
        .mockResolvedValueOnce({
          status: 200,
          data: { items: [row], total: 21, offset: 0 },
        })
        .mockRejectedValueOnce(new Error("Сбой"))
        .mockResolvedValueOnce({
          status: 200,
          data: { items: [{ ...row, rank: 21 }], total: 21, offset: 20 },
        });

      await store.setPage(1);
      await store.setPage(2);
      expect(store.items).toEqual([row]);
      expect(store.currentPage).toBe(1);
      expect(store.failedPage).toBe(2);
      await store.retry();
      expect(mocks.fetch.mock.calls[2][0]).toContain("offset=20");
      expect(store.currentPage).toBe(2);
      expect(store.failedPage).toBeNull();
      expect(store.items[0].rank).toBe(21);
    }
  );

  it.each([
    null,
    "",
    {},
    { items: [], total: -1, offset: 0 },
    { items: [null], total: 1, offset: 0 },
    { items: [{ rank: 1 }], total: 0, offset: 0 },
  ])("не заменяет данные некорректным ответом %j", async (data) => {
    const store = useLeaderboardStore();
    const page = { items: [{ userId: "me", rank: 1 }], total: 1, offset: 0 };

    mocks.fetch
      .mockResolvedValueOnce({ status: 200, data: page })
      .mockResolvedValueOnce({ status: data === "" ? 204 : 200, data });

    await store.reload();
    expect(await store.reload()).toBe(false);
    expect(store.items).toEqual(page.items);
    expect(store.failedPage).toBe(1);
  });

  it("не теряет добавление после запоздалого обновления той же страницы", async () => {
    const store = useLeaderboardMoviesStore();
    const snapshot = {
      status: 200,
      data: {
        items: [{ movieId: "film", inCollection: false }],
        total: 1,
        offset: 0,
        collectionCount: 0,
      },
    };
    let finish!: (value: unknown) => void;

    mocks.fetch.mockResolvedValueOnce(snapshot).mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      })
    );

    await store.reload();

    const pending = store.reload();

    store.syncMembership("film", true);
    finish(snapshot);
    await pending;
    expect(store.items[0].inCollection).toBe(true);
    expect(store.collectionCount).toBe(1);
  });

  it("не задваивает счётчик коллекции при повторном подтверждении из карточки", async () => {
    const store = useLeaderboardMoviesStore();

    mocks.fetch.mockResolvedValueOnce({
      status: 200,
      data: {
        items: [{ movieId: "film", inCollection: false }],
        collectionCount: 9,
        total: 100,
        offset: 20,
      },
    });

    await store.setPage(2);
    store.syncMembership("film", true);
    store.syncMembership("film", true);
    expect(store.collectionCount).toBe(10);
    expect(store.items[0].inCollection).toBe(true);
    store.syncMembership("film", false);
    expect(store.collectionCount).toBe(9);
  });

  it.each(["users", "movies"])(
    "оставляет последнюю страницу %s при обратном порядке ответов",
    async (kind) => {
      const row = (id: string, rank: number) =>
        kind === "users"
          ? {
              rank,
              userId: id,
              displayName: `Пользователь ${id}`,
              registeredAt: "2026-01-01T00:00:00Z",
              filmsCount: 10,
              serialsTotal: 3,
              serialsCompleted: 2,
              totalScore: 50,
              badges: [],
            }
          : {
              rank,
              movieId: id,
              title: `Фильм ${id}`,
              isSerial: false,
              publishDate: "2025-01-01",
              posterUrl: null,
              avgPersonalRate: 8,
              ratingsCount: 4,
            };
      const latestItems = [row("new", 41)];
      let finish!: (value: unknown) => void;

      mocks.fetch.mockReturnValueOnce(
        new Promise((resolve) => {
          finish = resolve;
        })
      );

      mocks.fetch.mockResolvedValueOnce({
        status: 200,
        data: { items: latestItems, total: 82, limit: 20, offset: 40 },
      });

      const store =
        kind === "users" ? useLeaderboardStore() : useLeaderboardMoviesStore();
      const pending = store.setPage(2);

      await store.setPage(3);
      expect(store.items).toEqual(latestItems);
      finish({
        status: 200,
        data: { items: [row("old", 21)], total: 61, limit: 20, offset: 20 },
      });

      await pending;
      expect(store.currentPage).toBe(3);
      expect(store.items).toEqual(latestItems);
      expect(store.total).toBe(82);
      expect(store.offset).toBe(40);
      expect(store.isLoading).toBe(false);
    }
  );
});
