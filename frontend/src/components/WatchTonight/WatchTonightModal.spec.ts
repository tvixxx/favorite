import { mount, flushPromises } from "@vue/test-utils";
import { reactive } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import WatchTonightModal from "./WatchTonightModal.vue";

const mocks = vi.hoisted(() => ({ get: vi.fn(), push: vi.fn() }));
const main = reactive({ userData: { id: "owner" }, sessionRevision: 0 });

vi.mock("@/services/api", () => ({ default: { get: mocks.get } }));
vi.mock("@/state/state", () => ({ useMainStore: () => main }));
vi.mock("vue-router", () => ({ useRouter: () => ({ push: mocks.push }) }));

const row = (id: string, extra = {}) => ({
  userId: "owner",
  movieId: id,
  seeLater: true,
  watchStatus: "NOT_STARTED",
  movie: {
    id,
    title: `Тайтл ${id}`,
    isSerial: false,
    contentKind: null,
    genres: ["DRAMA"],
    publishDate: "2020-01-01",
    poster: null,
  },
  ...extra,
});
let wrapper: ReturnType<typeof mount>;
const open = async (attachTo?: HTMLElement) => {
  wrapper = mount(WatchTonightModal, {
    attachTo,
    props: { modelValue: false },
    global: {
      stubs: {
        BaseModal: {
          props: ["modelValue"],
          template:
            '<section v-if="modelValue" role="dialog" tabindex="-1"><slot name="title"/><slot name="body"/><slot name="footer"/></section>',
        },
        BaseIcon: true,
      },
    },
  });

  await wrapper.setProps({ modelValue: true });
  await flushPromises();
};

const click = async (label: string) => {
  await wrapper
    .findAll("button")
    .find((b) => b.text() === label)!
    .trigger("click");

  await flushPromises();
};

beforeEach(() => {
  mocks.get.mockReset();
  mocks.push.mockReset();
  main.userData.id = "owner";
  main.sessionRevision = 0;
  vi.spyOn(Math, "random").mockReturnValue(0.4);
});

afterEach(() => {
  wrapper?.unmount();
  vi.restoreAllMocks();
});

describe("Что посмотреть сегодня", () => {
  it.each([
    [2, "1 вариант"],
    [3, "2 варианта"],
    [12, "11 вариантов"],
    [21, "20 вариантов"],
    [22, "21 вариант"],
  ] as const)(
    "показывает номер и остаток без повторов при %i записях",
    async (total, left) => {
      const items = Array.from({ length: total }, (_, index) =>
        row(String(index))
      );

      mocks.get.mockResolvedValue({ data: { total, items } });
      await open();

      const progress = wrapper.get('[role="status"]').text();

      expect(progress).toContain(`1 из ${total}`);
      expect(progress).toContain(`Ещё ${left} без повторов`);
    }
  );

  it("объясняет выбор и обновляет карточку вместе с обложкой", async () => {
    const film = row("film");
    const movie = {
      ...film.movie,
      genres: ["SCI_FI", "DRAMA"],
      poster: { url: "/full.jpg", thumbnailUrl: "/small.jpg" },
    };
    const series = row("series", {
      movie: {
        ...row("series").movie,
        isSerial: true,
        publishDate: null,
        genres: [],
      },
    });

    mocks.get.mockResolvedValue({
      data: { total: 2, items: [{ ...film, movie }, series] },
    });

    await open();

    const card = wrapper.get("article");

    expect(card.text()).toContain("Фильм");
    expect(card.text()).toContain("2020");
    expect(card.text()).toContain("Научная фантастика, Драма");
    expect(card.text()).toContain("Из «Буду смотреть»");
    expect(card.text()).toContain("Вы ещё не начинали просмотр.");
    expect(card.get('img[alt="Тайтл film постер"]').attributes("src")).toBe(
      "/small.jpg"
    );

    await click("Другой вариант");

    const next = wrapper.get("article");

    expect(next.text()).toContain("Сериал");
    expect(next.text()).not.toContain("2020");
    expect(next.text()).not.toContain("Драма");
    expect(
      next.get('img[alt="Тайтл series постер"]').attributes("src")
    ).toMatch(/^data:image\/svg\+xml/);

    await click("Открыть карточку");
    expect(mocks.push).toHaveBeenCalledWith("/detail/series");
  });

  it("при смене фильтров начинает новый круг и объясняет совпадение", async () => {
    const items = [
      row("a"),
      row("b"),
      row("c", { movie: { ...row("c").movie, isSerial: true } }),
      row("d", { movie: { ...row("d").movie, genres: ["COMEDY"] } }),
    ];

    mocks.get.mockResolvedValue({ data: { total: items.length, items } });
    await open();
    await click("Другой вариант");
    expect(wrapper.text()).toContain("2 из 4");

    await wrapper.get("#watch-tonight-genre").setValue("DRAMA");
    expect(wrapper.text()).toContain("1 из 3");
    expect(wrapper.text()).toContain("Подходит по жанру.");
    await wrapper.get("#watch-tonight-kind").setValue("film");
    expect(wrapper.text()).toContain("1 из 2");
    expect(wrapper.text()).toContain("Подходит по типу и жанру.");
    await wrapper.get("#watch-tonight-genre").setValue("any");
    expect(wrapper.text()).toContain("1 из 3");
    expect(wrapper.text()).toContain("Подходит по типу.");
    expect(mocks.get).toHaveBeenCalledTimes(1);
  });

  it("догружает весь список и не включает просмотренное, начатое и чужие фильтры страницы", async () => {
    mocks.get
      .mockResolvedValueOnce({ data: { total: 2, items: [row("a")] } })
      .mockResolvedValueOnce({ data: { total: 2, items: [row("b")] } });

    await open();
    expect(mocks.get).toHaveBeenCalledTimes(2);

    const queries = mocks.get.mock.calls.map(
      (call) => new URL(call[0], "http://localhost").searchParams
    );

    expect(Object.fromEntries(queries[0])).toEqual({
      seeLater: "true",
      watchStatus: "NOT_STARTED",
      limit: "100",
      offset: "0",
    });

    expect(queries[1].get("offset")).toBe("1");
    expect(wrapper.text()).toContain("1 из 2");

    const names = [wrapper.get("h3").text()];

    await click("Другой вариант");
    names.push(wrapper.get("h3").text());
    expect(new Set(names)).toEqual(new Set(["Тайтл a", "Тайтл b"]));
    expect(wrapper.text()).toContain("2 из 2");
    expect(wrapper.text()).toContain("Все варианты показаны");
    await click("Начать заново");
    expect(wrapper.text()).not.toContain("Все варианты показаны");
    expect(wrapper.text()).toContain("1 из 2");
  });

  it("фильтрует пять типов, старые null категории и жанры через настоящий интерфейс", async () => {
    const movies = [
      row("film"),
      row("series", { movie: { ...row("series").movie, isSerial: true } }),
      ...["ANIME", "ANIMATION", "TV_SHOW"].map((kind) =>
        row(kind, {
          movie: { ...row(kind).movie, contentKind: kind, genres: ["COMEDY"] },
        })
      ),
    ];

    mocks.get.mockResolvedValue({
      data: { total: movies.length, items: movies },
    });

    await open();
    for (const [value, title] of [
      ["film", "film"],
      ["series", "series"],
      ["ANIME", "ANIME"],
      ["ANIMATION", "ANIMATION"],
      ["TV_SHOW", "TV_SHOW"],
    ]) {
      await wrapper.get('select[id="watch-tonight-kind"]').setValue(value);
      expect(wrapper.get("h3").text()).toBe(`Тайтл ${title}`);
    }

    await wrapper.get('select[id="watch-tonight-genre"]').setValue("DRAMA");
    expect(wrapper.text()).toContain("Нет совпадений");
    expect(wrapper.text()).toContain("Попробуйте другие фильтры");
    await click("Сбросить фильтры");
    expect(wrapper.text()).toContain("1 из 5");
    expect(
      wrapper.get<HTMLSelectElement>("#watch-tonight-kind").element.value
    ).toBe("any");

    expect(
      wrapper.get<HTMLSelectElement>("#watch-tonight-genre").element.value
    ).toBe("any");
  });

  it("отличает пустой список от одного кандидата и открывает правильную карточку", async () => {
    mocks.get.mockResolvedValue({ data: { total: 1, items: [row("only")] } });
    await open();
    expect(wrapper.text()).toContain("1 из 1");
    expect(wrapper.text()).toContain("Единственный вариант");

    expect(
      wrapper
        .findAll("button")
        .find((b) => b.text() === "Другой вариант")!
        .attributes("disabled")
    ).toBeDefined();

    await click("Открыть карточку");
    expect(mocks.push).toHaveBeenCalledWith("/detail/only");
    expect(wrapper.emitted("update:modelValue")).toContainEqual([false]);
    expect(mocks.get).toHaveBeenCalledTimes(1);
  });

  it("показывает пустой список и переход в каталог", async () => {
    mocks.get.mockResolvedValue({ data: { total: 0, items: [] } });
    await open();
    expect(wrapper.text()).toContain("Пока нечего предложить");
    await click("Открыть каталог");
    expect(mocks.push).toHaveBeenCalledWith("/library/catalog");
  });

  it("повторяет после ошибки и не выдаёт изменившуюся пагинацию за полный список", async () => {
    mocks.get
      .mockResolvedValueOnce({ data: { total: 2, items: [row("a")] } })
      .mockResolvedValueOnce({ data: { total: 3, items: [row("b")] } });

    await open();
    expect(wrapper.text()).toContain("Не удалось загрузить список");
    mocks.get.mockResolvedValue({ data: { total: 1, items: [row("good")] } });
    await click("Повторить");
    expect(wrapper.get("h3").text()).toBe("Тайтл good");
  });

  it("оставляет фокус в диалоге при повторе запроса", async () => {
    const host = document.createElement("div");

    document.body.append(host);
    try {
      mocks.get.mockRejectedValueOnce(new Error("Нет связи"));
      await open(host);

      const retry = wrapper
        .findAll("button")
        .find((button) => button.text() === "Повторить")!;

      retry.element.focus();
      expect(document.activeElement).toBe(retry.element);
      mocks.get.mockResolvedValue({ data: { total: 1, items: [row("new")] } });
      await click("Повторить");
      expect(wrapper.get("h3").text()).toBe("Тайтл new");
      expect(
        wrapper.get('[role="dialog"]').element.contains(document.activeElement)
      ).toBe(true);
    } finally {
      host.remove();
    }
  });

  it.each(["закрытие", "смена аккаунта"])(
    "не показывает поздний ответ: %s",
    async (action) => {
      let finish!: (value: unknown) => void;

      mocks.get.mockReturnValue(
        new Promise((resolve) => {
          finish = resolve;
        })
      );

      await open();
      if (action === "закрытие") await wrapper.setProps({ modelValue: false });
      else main.sessionRevision++;
      expect(mocks.get.mock.calls[0][1].signal.aborted).toBe(true);
      finish({ data: { total: 1, items: [row("secret")] } });
      await flushPromises();
      expect(wrapper.text()).not.toContain("Тайтл secret");
      expect(mocks.push).not.toHaveBeenCalled();
    }
  );

  it.each(["чужая запись", "повтор строки"])(
    "не показывает недостоверный ответ: %s",
    async (issue) => {
      const items =
        issue === "чужая запись"
          ? [row("private", { userId: "another-owner" })]
          : [row("same"), row("same")];

      mocks.get.mockResolvedValue({ data: { total: items.length, items } });
      await open();
      expect(wrapper.text()).toContain("Не удалось загрузить список");
      expect(
        wrapper
          .findAll("button")
          .some((button) => button.text() === "Открыть карточку")
      ).toBe(false);
    }
  );

  it("не выбирает начатые или просмотренные произведения даже при лишних строках ответа", async () => {
    mocks.get.mockResolvedValue({
      data: {
        total: 4,
        items: [
          row("watching", { watchStatus: "WATCHING" }),
          row("completed", { watchStatus: "COMPLETED" }),
          row("later-false", { seeLater: false }),
          row("eligible"),
        ],
      },
    });

    await open();
    expect(wrapper.get("h3").text()).toBe("Тайтл eligible");
    expect(wrapper.text()).toContain("1 из 1");
    expect(wrapper.text()).toContain("Единственный вариант");
  });
});
