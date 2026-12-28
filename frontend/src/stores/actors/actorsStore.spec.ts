import {
  createPinia,
  disposePinia,
  getActivePinia,
  setActivePinia,
} from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useActorsStore } from "./actorsStore";

const mocks = vi.hoisted(() => ({ fetch: vi.fn() }));

vi.mock("@/composable", () => ({
  useFetch: mocks.fetch,
  FETCH_METHOD: { get: "GET", post: "POST", patch: "PATCH" },
}));

describe("Поиск и выбор актёров", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    mocks.fetch.mockReset();
  });

  afterEach(() => disposePinia(getActivePinia()!));

  it("показывает русские имена первыми и сохраняет порядок при добавлении нового актёра", async () => {
    mocks.fetch.mockResolvedValueOnce({
      status: 200,
      data: {
        items: [
          { id: "en", name: "Asami Seto" },
          { id: "ru", name: "Юрий Борисов" },
        ],
        total: 2,
      },
    });

    const store = useActorsStore();

    await store.fetchActorsForPickers();
    expect(
      new URL(
        mocks.fetch.mock.calls[0][0],
        "http://localhost"
      ).searchParams.get("order")
    ).toBe("ru-first");

    mocks.fetch.mockResolvedValueOnce({
      status: 201,
      data: { id: "new", name: "Александр Петров" },
    });

    await store.addActorByName("Александр Петров");
    expect(store.pickerActors.map((actor) => actor.name)).toEqual([
      "Александр Петров",
      "Юрий Борисов",
      "Asami Seto",
    ]);
  });

  it("собирает варианты селекта страницами с учётом лимита API 100", async () => {
    const actors = Array.from({ length: 101 }, (_, index) => ({
      id: `actor-${index}`,
      name: `Актёр ${index}`,
    }));

    mocks.fetch.mockImplementation(async (url: string) => {
      const params = new URL(url, "http://localhost").searchParams;
      const offset = Number(params.get("offset"));
      const limit = Math.min(100, Number(params.get("limit")));

      return {
        status: 200,
        data: {
          items: actors.slice(offset, offset + limit),
          total: actors.length,
        },
      };
    });

    const store = useActorsStore();

    await store.fetchActorsForPickers();
    expect(store.pickerActors).toHaveLength(100);
    expect(mocks.fetch).toHaveBeenCalledOnce();
    await store.loadMorePickerActors();
    expect(store.pickerActors).toHaveLength(101);
    expect(store.pickerActors[100].id).toBe("actor-100");
  });

  it("находит человека за пределами первой выборки и не создаёт дубль по оригинальному имени", async () => {
    const actor = { id: "501", name: "Асами Сэто", originalName: "Asami Seto" };

    mocks.fetch.mockResolvedValue({
      status: 200,
      data: { items: [actor], total: 1 },
    });

    const store = useActorsStore();

    await store.fetchActorsForPickers("Seto");
    expect(
      new URL(
        mocks.fetch.mock.calls[0][0],
        "http://localhost"
      ).searchParams.get("q")
    ).toBe("Seto");

    expect((await store.addActorByName("Asami Seto")).id).toBe("501");
    expect(mocks.fetch).toHaveBeenCalledOnce();
  });

  it("при смене запроса оставляет выбранные имена и игнорирует запоздавшие результаты", async () => {
    const store = useActorsStore();
    const selected = { id: "keep", name: "Том Хэнкс" };

    mocks.fetch.mockResolvedValueOnce({
      status: 200,
      data: { items: [selected], total: 1 },
    });

    await store.fetchActorsForPickers();

    let finish!: (v: unknown) => void;

    mocks.fetch
      .mockReturnValueOnce(
        new Promise((r) => {
          finish = r;
        })
      )
      .mockResolvedValueOnce({
        status: 200,
        data: { items: [{ id: "current", name: "Асами Сэто" }], total: 1 },
      });

    const old = store.fetchActorsForPickers("first", ["keep"]);

    await store.fetchActorsForPickers("second", ["keep"]);
    finish({
      status: 200,
      data: { items: [{ id: "old", name: "Старый" }], total: 1 },
    });

    await old;
    expect(store.pickerActors.map((a) => a.id)).toEqual(["keep", "current"]);
  });

  it("запрашивает фильмы с учётом поиска, страницы и избранного", async () => {
    const store = useActorsStore();

    mocks.fetch.mockResolvedValueOnce({
      status: 200,
      data: { items: [{ id: "f", title: "Кино", actors: [] }], total: 42 },
    });

    await store.fetchActorsPage({
      view: "films",
      favoritesOnly: true,
      q: "Кино",
      page: 2,
      pageSize: 10,
    });

    const url = new URL(mocks.fetch.mock.calls[0][0], "http://localhost");

    expect(url.pathname.endsWith("/actors/library")).toBe(true);
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      view: "films",
      favoritesOnly: "true",
      q: "Кино",
      limit: "10",
      offset: "10",
    });

    expect(store.filmPageItems[0].title).toBe("Кино");
    expect(store.actorsPageTotal).toBe(42);
    store.resetSession();
    expect(store.filmPageItems).toEqual([]);
    expect(store.actorsPageTotal).toBe(0);
  });

  it("очищает указатель при смене пользователя", async () => {
    const store = useActorsStore();
    const letters = [{ letter: "Я", offset: 0 }];

    mocks.fetch.mockResolvedValueOnce({
      status: 200,
      data: { items: [{ id: "p", name: "Яна" }], total: 1, letters },
    });

    await store.fetchActorsPage();
    expect(store.actorsLetters).toEqual(letters);
    store.resetSession();
    expect(store.actorsLetters).toEqual([]);
  });

  it("при выходе отбрасывает запоздавшие личные отметки", async () => {
    const store = useActorsStore();
    let finish!: (response: unknown) => void;

    mocks.fetch.mockReturnValueOnce(
      new Promise((r) => {
        finish = r;
      })
    );

    const pending = store.fetchActorsPage();

    store.resetSession();
    finish({
      status: 200,
      data: { items: [{ id: "a", isFavorite: true }], total: 1 },
    });

    await pending;
    expect(store.actorsPageItems).toEqual([]);
  });

  it("отмечает актёра во всех фильмах на странице, а при ошибке не подменяет состояние", async () => {
    const actor = { id: "a", name: "Имя", isFavorite: false };
    const store = useActorsStore();

    mocks.fetch.mockResolvedValueOnce({
      status: 200,
      data: {
        items: [
          { id: "one", actors: [{ ...actor }] },
          { id: "two", actors: [{ ...actor }] },
        ],
        total: 2,
      },
    });

    await store.fetchActorsPage({ view: "films" });
    mocks.fetch.mockRejectedValueOnce(new Error("network"));
    await expect(store.setFavorite(actor, true)).rejects.toThrow();
    expect(store.filmPageItems.map((f) => f.actors[0].isFavorite)).toEqual([
      false,
      false,
    ]);

    mocks.fetch.mockResolvedValueOnce({
      status: 200,
      data: { isFavorite: true },
    });

    await store.setFavorite(actor, true);
    expect(store.filmPageItems.map((f) => f.actors[0].isFavorite)).toEqual([
      true,
      true,
    ]);
  });

  it("не заменяет новый поиск старым ответом страницы", async () => {
    let finish!: (data: unknown) => void;

    mocks.fetch.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = (data) => resolve({ status: 200, data });
      })
    );

    mocks.fetch.mockResolvedValueOnce({
      status: 200,
      data: { items: [{ id: "new", name: "Новый" }], total: 1 },
    });

    const store = useActorsStore();
    const pending = store.fetchActorsPage({ q: "old" });

    await store.fetchActorsPage({ q: "new" });
    finish({ items: [{ id: "old", name: "Старый" }], total: 1 });
    await pending;
    expect(store.actorsPageItems.map((actor) => actor.id)).toEqual(["new"]);
  });

  it("обрезает пробелы и повторно использует актёра с тем же именем", async () => {
    mocks.fetch.mockResolvedValueOnce({
      status: 200,
      data: { items: [{ id: "existing", name: "Том Хэнкс" }], total: 1 },
    });

    const store = useActorsStore();

    await store.fetchActorsForPickers();
    expect((await store.addActorByName("  том хэнкс  ")).id).toBe("existing");
    expect(mocks.fetch).toHaveBeenCalledOnce();
  });

  it("объединяет параллельное создание актёра с одним именем", async () => {
    let finish!: (value: unknown) => void;

    mocks.fetch.mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        })
    );

    const store = useActorsStore();
    const first = store.addActorByName("Том Хэнкс");
    const second = store.addActorByName("  том хэнкс  ");

    expect(mocks.fetch).toHaveBeenCalledOnce();
    finish({ status: 201, data: { id: "actor-id", name: "Том Хэнкс" } });
    expect(
      (await Promise.all([first, second])).map((actor) => actor.id)
    ).toEqual(["actor-id", "actor-id"]);
  });
});
