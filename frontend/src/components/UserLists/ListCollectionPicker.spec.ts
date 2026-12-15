import { mount, flushPromises } from "@vue/test-utils";
import { describe, it, expect, vi, afterEach } from "vitest";
import ListCollectionPicker from "./ListCollectionPicker.vue";

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  add: vi.fn(),
  remove: vi.fn(),
}));

vi.mock("@/services/api", () => ({ default: { get: mocks.get } }));
vi.mock("@/stores/userLists/userListsStore", () => ({
  useUserListsStore: () => ({
    addMovieToList: mocks.add,
    removeMovieFromList: mocks.remove,
  }),
}));

const movie = (id: string) => ({
  movieId: id,
  movie: {
    id,
    title: id,
    poster: null,
    countryCodes: [],
    genres: [],
    isSerial: false,
  },
});

function render() {
  return mount(ListCollectionPicker, {
    props: { userId: "me", listId: "my-list", includedIds: ["present"] },
    global: { stubs: { MoviePoster: true, BaseIcon: true } },
  });
}

describe("Добавление из коллекции в открытый список", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.resetAllMocks();
  });

  it("отправляет фильтр списка до пагинации и добавляет только выбранный фильм один раз", async () => {
    mocks.get.mockResolvedValue({
      data: { items: [movie("present"), movie("Светлячок")], total: 2 },
    });

    let finish!: () => void;

    mocks.add.mockImplementation(
      () =>
        new Promise<void>((r) => {
          finish = r;
        })
    );

    const w = render();

    await flushPromises();
    expect(mocks.get).toHaveBeenCalledWith(
      "/users/me/movies/page",
      expect.objectContaining({
        params: expect.objectContaining({
          excludeListId: "my-list",
          offset: 0,
        }),
      })
    );

    expect(w.text()).not.toContain("present");

    const add = w.get('button[aria-label="Добавить Светлячок"]');

    await add.trigger("click");
    await add.trigger("click");
    expect(mocks.add).toHaveBeenCalledExactlyOnceWith(
      "me",
      "my-list",
      "Светлячок"
    );

    finish();
    await flushPromises();
    await w.get('button[aria-label="Отменить добавление"]').trigger("click");
    expect(mocks.remove).toHaveBeenCalledExactlyOnceWith(
      "me",
      "my-list",
      "Светлячок"
    );

    w.unmount();
  });

  it("при быстром поиске не подменяет новые результаты запоздавшими", async () => {
    vi.useFakeTimers();

    let finish!: (value: unknown) => void;

    mocks.get
      .mockImplementationOnce(
        () =>
          new Promise((r) => {
            finish = r;
          })
      )
      .mockResolvedValue({ data: { items: [movie("Дом")], total: 1 } });

    const w = render();

    await w.get("input").setValue("Дом");
    await vi.advanceTimersByTimeAsync(400);
    finish({ data: { items: [movie("Старое")], total: 1 } });
    await flushPromises();
    expect(w.text()).toContain("Дом");
    expect(w.text()).not.toContain("Старое");
    expect(mocks.get).toHaveBeenLastCalledWith(
      "/users/me/movies/page",
      expect.objectContaining({ params: expect.objectContaining({ q: "Дом" }) })
    );

    w.unmount();
  });
});
