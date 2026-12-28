import {
  createPinia,
  disposePinia,
  getActivePinia,
  setActivePinia,
} from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useUserListsStore } from "./userListsStore";

const mocks = vi.hoisted(() => ({ fetch: vi.fn() }));

vi.mock("@/composable", () => ({
  useFetch: mocks.fetch,
  FETCH_METHOD: { get: "GET", post: "POST", patch: "PATCH", delete: "DELETE" },
}));

const list = (id: string) => ({
  id,
  name: id,
  createdAt: "2026-01-01",
  items: [],
  _count: { items: 2 },
});

describe("Состояние пользовательских списков", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    mocks.fetch.mockReset();
  });

  afterEach(() => disposePinia(getActivePinia()!));

  it("запрашивает вхождения и обложки всех подборок одним запросом", async () => {
    mocks.fetch.mockResolvedValue({
      status: 200,
      data: [
        { ...list("a"), containsMovie: false },
        { ...list("b"), containsMovie: true },
      ],
    });

    const result = await useUserListsStore().fetchLists("me", "movie-id");

    expect(mocks.fetch).toHaveBeenCalledTimes(1);
    expect(mocks.fetch.mock.calls[0][0]).toBe(
      "/users/me/lists?movieId=movie-id"
    );

    expect(result.map((item) => item.containsMovie)).toEqual([false, true]);
  });

  it("при групповом добавлении обновляет только фактически изменённые счётчики", async () => {
    const store = useUserListsStore();

    mocks.fetch
      .mockResolvedValueOnce({ status: 200, data: [list("a"), list("b")] })
      .mockResolvedValueOnce({ status: 201, data: ["b"] })
      .mockResolvedValueOnce({ status: 201, data: ["b"] });

    await store.fetchLists("me");

    const changed = await store.setMembership("me", "movie", ["a", "b"], true);

    expect(changed).toEqual(["b"]);
    expect(store.lists.map((l) => l._count.items)).toEqual([2, 3]);
    await store.setMembership("me", "movie", changed, false);
    expect(store.lists.map((l) => l._count.items)).toEqual([2, 2]);
  });

  it("не заменяет текущий список поздним ответом предыдущего", async () => {
    let finish!: (data: unknown) => void;

    mocks.fetch.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = (data) => resolve({ status: 200, data });
      })
    );

    mocks.fetch.mockResolvedValueOnce({ status: 200, data: list("new") });

    const store = useUserListsStore();
    const pending = store.fetchListById("user-id", "old");

    await store.fetchListById("user-id", "new");
    finish(list("old"));
    await pending;
    expect(store.currentList?.id).toBe("new");
  });

  it("не выключает общий loading, пока ещё загружается деталь", async () => {
    let finishLists!: (data: unknown) => void;
    let finishDetail!: (data: unknown) => void;

    mocks.fetch.mockReturnValueOnce(
      new Promise((resolve) => {
        finishLists = (data) => resolve({ status: 200, data });
      })
    );

    mocks.fetch.mockReturnValueOnce(
      new Promise((resolve) => {
        finishDetail = (data) => resolve({ status: 200, data });
      })
    );

    const store = useUserListsStore();
    const summaries = store.fetchLists("user-id");
    const detail = store.fetchListById("user-id", "list-id");

    finishLists([list("list-id")]);
    await summaries;
    expect(store.isLoading).toBe(true);
    finishDetail(list("list-id"));
    await detail;
    expect(store.isLoading).toBe(false);
  });

  it("не восстанавливает данные списков после выхода", async () => {
    let finish!: (data: unknown) => void;

    mocks.fetch.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = (data) => resolve({ status: 200, data });
      })
    );

    const store = useUserListsStore();
    const pending = store.fetchLists("user-id");

    store.resetSession();
    finish([list("old")]);
    await pending;
    expect(store.lists).toEqual([]);
  });

  it("сразу показывает добавленное кино внутри открытого списка и позволяет отменить", async () => {
    const store = useUserListsStore();
    const item = {
      id: "item",
      movieId: "movie",
      listId: "list",
      movie: { title: "Светлячок" },
    };

    mocks.fetch
      .mockResolvedValueOnce({ status: 200, data: [list("list")] })
      .mockResolvedValueOnce({ status: 200, data: list("list") })
      .mockResolvedValueOnce({ status: 201, data: item })
      .mockResolvedValueOnce({ status: 200, data: true });

    await store.fetchLists("me");
    await store.fetchListById("me", "list");
    await store.addMovieToList("me", "list", "movie");
    expect(store.currentList?.items).toEqual([item]);
    expect(store.lists[0]._count.items).toBe(3);
    await store.removeMovieFromList("me", "list", "movie");
    expect(store.currentList?.items).toEqual([]);
    expect(store.lists[0]._count.items).toBe(2);
  });

  it("обновляет счётчик списка после удаления тайтла", async () => {
    mocks.fetch.mockResolvedValueOnce({ status: 200, data: [list("list-id")] });
    mocks.fetch.mockResolvedValueOnce({ status: 200, data: true });

    const store = useUserListsStore();

    await store.fetchLists("user-id");
    await store.removeMovieFromList("user-id", "list-id", "movie-id");
    expect(store.lists[0]._count.items).toBe(1);
  });
});
