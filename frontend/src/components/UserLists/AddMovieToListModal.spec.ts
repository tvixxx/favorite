import { reactive } from "vue";
import { flushPromises, mount } from "@vue/test-utils";
import { Button, Input } from "ant-design-vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AddMovieToListModal from "./AddMovieToListModal.vue";

const mocks = vi.hoisted(() => ({
  fetch: vi.fn(),
  fetchLists: vi.fn(),
  create: vi.fn(),
  add: vi.fn(),
  conflict: new Error("conflict"),
}));
const list = (id: string, name: string) => ({
  id,
  userId: "owner",
  name,
  color: "#ff0032",
  labels: ["кино"],
  _count: { items: 1 },
  containsMovie: id === "a" ? true : id === "broken" ? undefined : false,
});
const state = reactive({
  sortedLists: [
    list("a", "Вечер"),
    list("b", "Семья"),
    list("broken", "Недоступный"),
  ],
  isLoading: false,
  isError: null,
  fetchLists: mocks.fetchLists,
  createList: mocks.create,
  setMembership: mocks.add,
});

vi.mock("@/stores", () => ({ useUserListsStore: () => state }));
vi.mock("@/composable", () => ({
  useFetch: mocks.fetch,
  FETCH_METHOD: { get: "GET" },
}));

vi.mock("@/services/api", () => ({
  getApiResponseMessage: () => undefined,
  isApiConflictError: (error: unknown) => error === mocks.conflict,
}));

vi.mock("ant-design-vue", async (original) => ({
  ...(await original<typeof import("ant-design-vue")>()),
  message: { error: vi.fn(), success: vi.fn(), warning: vi.fn() },
}));

describe("Добавление произведения в пользовательский список", () => {
  let wrapper: ReturnType<typeof mount>;
  const render = (
    open = true,
    mode: "MULTIPLE" | "QUICK" | "INLINE" = "QUICK"
  ) => {
    wrapper = mount(AddMovieToListModal, {
      props: { mode, modelValue: open, userId: "owner", movieId: "movie-1" },
      global: {
        components: { AButton: Button, AInput: Input },
        stubs: {
          BaseModal: {
            props: ["modelValue"],
            template:
              '<section v-if="modelValue"><slot name="title"/><slot name="body"/><slot name="footer"/></section>',
          },
          BaseIcon: true,
          MoviePoster: true,
          RowsSkeleton: true,
        },
      },
    });

    return wrapper;
  };
  const item = (name: string) => {
    const found = wrapper
      .findAll(".lists-modal__list-item")
      .find((row) => row.text().includes(name));

    if (!found) throw new Error(`Список ${name} не найден`);

    return found;
  };

  beforeEach(() => {
    state.sortedLists = [
      list("a", "Вечер"),
      list("b", "Семья"),
      list("broken", "Недоступный"),
    ];

    mocks.fetch.mockReset();
    mocks.fetchLists
      .mockReset()
      .mockImplementation(async (_user, movie) =>
        state.sortedLists.map((row) =>
          movie === "movie-1" ? row : { ...row, containsMovie: false }
        )
      );

    mocks.add.mockReset().mockImplementation(async (_user, _movie, ids) => ids);
    mocks.create
      .mockReset()
      .mockImplementation(
        async (
          userId: string,
          payload: { name: string; color: string; labels: string[] }
        ) => {
          const created = {
            ...list("created", payload.name),
            userId,
            color: payload.color,
            labels: payload.labels,
          };

          state.sortedLists = [...state.sortedLists, created];

          return created;
        }
      );
  });

  const pressed = (name: string) =>
    item(name).get("button").attributes("aria-pressed");
  const createForm = async () => {
    await wrapper.get(".lists-modal__new").trigger("click");
  };

  afterEach(() => wrapper?.unmount());

  it("подтверждает несколько отметок вместе и отменяет только реальные добавления", async () => {
    state.sortedLists.push(list("c", "Ещё"));
    mocks.add.mockResolvedValueOnce(["c"]);
    render(true, "MULTIPLE");
    await flushPromises();
    expect(item("Вечер").get("button").attributes("disabled")).toBeDefined();
    for (const n of ["Семья", "Ещё"])
      await item(n).get("button").trigger("click");
    expect(mocks.add).not.toHaveBeenCalled();
    await wrapper.get(".lists-modal__apply").trigger("click");
    await flushPromises();
    expect(mocks.add).toHaveBeenCalledWith(
      "owner",
      "movie-1",
      ["b", "c"],
      true
    );

    expect(pressed("Семья")).toBe("true");
    await wrapper.get(".lists-modal__undo").trigger("click");
    await flushPromises();
    expect(mocks.add).toHaveBeenLastCalledWith(
      "owner",
      "movie-1",
      ["c"],
      false
    );

    expect(pressed("Ещё")).toBe("false");
    expect(pressed("Вечер")).toBe("true");
  });

  it("передаёт в карточку число подтверждённых списков без чернового выбора", async () => {
    state.sortedLists = [list("a", "Вечер"), list("b", "Семья")];
    render(true, "MULTIPLE");
    await flushPromises();

    const count = () => wrapper.emitted("membershipCount")?.at(-1);

    expect(count()).toEqual([1]);
    await item("Семья").get("button").trigger("click");
    expect(count()).toEqual([1]);
    await wrapper.get(".lists-modal__apply").trigger("click");
    await flushPromises();
    expect(count()).toEqual([2]);
    await wrapper.setProps({ modelValue: false });
    expect(count()).toEqual([2]);
  });

  it("в карточке меняет состав сразу, без отдельного окна", async () => {
    render(true, "INLINE");
    await flushPromises();
    expect(wrapper.find(".lists-modal--inline").exists()).toBe(true);
    await item("Вечер").get("button").trigger("click");
    await flushPromises();
    expect(mocks.add).toHaveBeenCalledWith("owner", "movie-1", ["a"], false);
    expect(pressed("Вечер")).toBe("false");
  });

  it("после ошибки сводки повторяет один запрос без запроса составов", async () => {
    mocks.fetchLists.mockRejectedValueOnce(new Error("network"));
    render();
    await flushPromises();
    await wrapper.get('[role="alert"] button').trigger("click");
    await flushPromises();
    expect(mocks.fetchLists).toHaveBeenCalledTimes(2);
    expect(mocks.fetch).not.toHaveBeenCalled();
    expect(pressed("Вечер")).toBe("true");
  });

  it("загружает списки при открытии, учитывает присутствие и продолжает после ошибки одного списка", async () => {
    render(false);
    expect(mocks.fetchLists).not.toHaveBeenCalled();
    await wrapper.setProps({ modelValue: true });
    await flushPromises();
    expect(pressed("Вечер")).toBe("true");
    expect(pressed("Семья")).toBe("false");
    expect(
      item("Недоступный").get("button").attributes("disabled")
    ).toBeDefined();

    expect(mocks.fetchLists).toHaveBeenCalledWith("owner", "movie-1");
    expect(mocks.fetch).not.toHaveBeenCalled();
    await item("Семья").get("button").trigger("click");
    await flushPromises();
    expect(mocks.add).toHaveBeenCalledWith("owner", "movie-1", ["b"], true);
    expect(pressed("Семья")).toBe("true");
  });

  it("создаёт список с выбранным цветом и уникальными метками, затем очищает форму", async () => {
    render();
    await flushPromises();
    await createForm();
    await wrapper
      .get('input[placeholder="Название списка"]')
      .setValue("  Мой вечер  ");

    await wrapper
      .get('input[placeholder^="Метки списка через запятую"]')
      .setValue(" друзья, драма,друзья, ");

    const color = "#007CFF";
    const swatch = wrapper.get(`button[aria-label="Цвет ${color}"]`);

    await swatch.trigger("click");

    const create = wrapper
      .findAll("button")
      .find((button) => button.text() === "Создать и добавить")!;

    await create.trigger("click");
    await flushPromises();
    expect(mocks.create).toHaveBeenCalledWith("owner", {
      name: "Мой вечер",
      movieId: "movie-1",
      color,
      labels: ["друзья", "драма"],
    });

    expect(item("Мой вечер").exists()).toBe(true);
    expect(
      (
        wrapper.get('input[placeholder="Название списка"]')
          .element as HTMLInputElement
      ).value
    ).toBe("");

    expect(
      (
        wrapper.get('input[placeholder^="Метки списка через запятую"]')
          .element as HTMLInputElement
      ).value
    ).toBe("");
  });

  it("при конфликте помечает тайтл как уже добавленный", async () => {
    mocks.add.mockRejectedValueOnce(mocks.conflict);
    render();
    await flushPromises();
    await item("Семья").get("button").trigger("click");
    await flushPromises();
    expect(pressed("Семья")).toBe("true");
  });

  it("после сетевой ошибки оставляет возможность повторить добавление", async () => {
    mocks.add.mockRejectedValueOnce(new Error("offline"));
    render();
    await flushPromises();
    await item("Семья").get("button").trigger("click");
    await flushPromises();
    expect(pressed("Семья")).toBe("false");
    await item("Семья").get("button").trigger("click");
    await flushPromises();
    expect(pressed("Семья")).toBe("true");
  });

  it("закрывается по событию и сохраняет незавершённый ввод при повторном открытии", async () => {
    render(true, "MULTIPLE");
    await flushPromises();
    await createForm();
    await wrapper
      .get('input[placeholder="Название списка"]')
      .setValue("Черновик");

    await wrapper
      .findAll("button")
      .find((button) => button.text() === "Закрыть")!
      .trigger("click");

    expect(wrapper.emitted("update:modelValue")).toEqual([[false]]);
    await wrapper.setProps({ modelValue: false });
    await wrapper.setProps({ modelValue: true });
    await flushPromises();
    expect(
      (
        wrapper.get('input[placeholder="Название списка"]')
          .element as HTMLInputElement
      ).value
    ).toBe("Черновик");
  });

  it("поздняя проверка присутствия не отменяет успешное добавление после повторного открытия", async () => {
    let finish!: (value: typeof state.sortedLists) => void;

    mocks.fetchLists.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      })
    );

    render();
    await wrapper.setProps({ modelValue: false });
    await wrapper.setProps({ modelValue: true });
    await flushPromises();
    await item("Семья").get("button").trigger("click");
    await flushPromises();
    expect(pressed("Семья")).toBe("true");
    finish([list("b", "Семья")]);
    await flushPromises();
    expect(pressed("Семья")).toBe("true");
  });

  it("повторное открытие использует новый ответ сводки", async () => {
    let finish!: (value: typeof state.sortedLists) => void;

    mocks.fetchLists.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      })
    );

    render();
    await wrapper.setProps({ modelValue: false });
    mocks.fetchLists.mockResolvedValueOnce([
      { ...list("a", "Вечер"), containsMovie: false },
    ]);

    await wrapper.setProps({ modelValue: true });
    await flushPromises();
    expect(pressed("Вечер")).toBe("false");
    finish([list("a", "Вечер")]);
    await flushPromises();
    expect(pressed("Вечер")).toBe("false");
  });

  it("перепроверяет списки при смене произведения и не переносит результат старого добавления", async () => {
    render();
    await flushPromises();

    let finish!: () => void;

    mocks.add.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        finish = resolve;
      })
    );

    await item("Семья").get("button").trigger("click");
    await wrapper.setProps({ movieId: "movie-2" });
    await flushPromises();
    expect(pressed("Вечер")).toBe("false");
    finish();
    await flushPromises();
    expect(pressed("Семья")).toBe("false");
    await item("Семья").get("button").trigger("click");
    await flushPromises();
    expect(mocks.add).toHaveBeenLastCalledWith("owner", "movie-2", ["b"], true);
  });
});
