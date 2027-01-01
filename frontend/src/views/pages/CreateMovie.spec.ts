import { mount, flushPromises } from "@vue/test-utils";
import { Form } from "ant-design-vue";
import { afterEach, describe, expect, it, vi } from "vitest";
import CreateMovie from "./CreateMovie.vue";
import api from "@/services/api";

vi.mock("ant-design-vue/es/date-picker", () => ({
  default: {
    name: "ADatePicker",
    props: ["value"],
    emits: ["update:value"],
    template: `<input data-year :value="value" @input="$emit('update:value',$event.target.value)" />`,
  },
}));

const mocks = vi.hoisted(() => ({
  create: vi.fn(),
  addPersonal: vi.fn(),
  fetch: vi.fn(),
  addActor: vi.fn(),
  upload: vi.fn(),
  discard: vi.fn(),
}));

vi.mock("@/services/media", () => ({
  uploadImage: mocks.upload,
  discardImage: mocks.discard,
}));

vi.mock("vue-router", () => ({
  useRouter: () => ({ back: vi.fn() }),
  RouterLink: { props: ["to"], template: "<a><slot /></a>" },
}));

vi.mock("@/state/state", () => ({
  useMainStore: () => ({ userData: { id: "user-id" }, sessionRevision: 0 }),
}));

vi.mock("@/stores/movies/moviesStore", () => ({
  useMoviesStore: () => ({ createMovie: mocks.create }),
}));

vi.mock("@/stores", async (original) => ({
  ...(await original<Record<string, unknown>>()),
  useUserMoviesStore: () => ({
    isLoaded: true,
    addUserMovie: mocks.addPersonal,
    fetchUserMovies: mocks.fetch,
  }),
}));

vi.mock("@/stores/actors/actorsStore", () => ({
  useActorsStore: () => ({
    fetchActorsForPickers: vi.fn(),
    pickerActors: [],
    addActorByName: mocks.addActor,
  }),
}));

vi.mock("@/services/api", () => ({
  default: { get: vi.fn().mockResolvedValue({ data: [] }) },
  getApiResponseMessage: vi.fn(),
  isApiConflictError: () => false,
}));

describe("Создание через форму", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("не меняет иллюстрацию постера при вводе названия", async () => {
    const wrapper = render();
    const before = wrapper
      .get('img[alt="Предпросмотр постера"]')
      .attributes("src");

    await wrapper
      .get('input[placeholder="Например: Интерстеллар"]')
      .setValue("Новое название");

    expect(
      wrapper.get('img[alt="Предпросмотр постера"]').attributes("src")
    ).toBe(before);

    wrapper.unmount();
  });

  it("сохраняет произведение с неизвестной страной без фиктивного кода", async () => {
    mocks.create.mockReset().mockResolvedValue({ id: "movie-id" });
    mocks.fetch.mockResolvedValue(undefined);

    const wrapper = render(true);

    await wrapper
      .get('input[placeholder="Например: Интерстеллар"]')
      .setValue("Фильм без страны");

    await chooseFilm(wrapper);
    await wrapper.get('select[aria-label="Страны"]').setValue([]);
    await wrapper.get("textarea").setValue("Описание фильма");
    await wrapper.get("form").trigger("submit");
    await vi.waitFor(() => expect(mocks.create).toHaveBeenCalledOnce());
    expect(mocks.create.mock.calls[0][0].countryCodes).toEqual([]);
    await flushPromises();
    expect(wrapper.get(".cm-success").text()).toContain(
      "Добавлено в коллекцию"
    );

    wrapper.unmount();
    vi.unstubAllGlobals();
  });

  it("показывает ручную форму при отключённом каталоге", async () => {
    vi.mocked(api.get).mockResolvedValueOnce({ data: { enabled: false } });

    const off = render();

    await flushPromises();
    expect(off.find('[aria-label="Способ добавления"]').exists()).toBe(false);
    expect(off.get("form.cm-form").isVisible()).toBe(true);
    off.unmount();
  });

  it("показывает ручную форму при ошибке проверки каталога", async () => {
    vi.mocked(api.get).mockRejectedValueOnce(new Error("Network error"));

    const wrapper = render();

    await flushPromises();
    expect(wrapper.get("form.cm-form").isVisible()).toBe(true);
    wrapper.unmount();
  });

  it("повторяет проверку TheTVDB после сбоя, сохраняя ручной черновик", async () => {
    vi.useFakeTimers();
    vi.mocked(api.get).mockRejectedValueOnce(new Error("offline"));

    const wrapper = render();

    await flushPromises();
    await vi.advanceTimersByTimeAsync(300);

    const title = wrapper.get<HTMLInputElement>(
      'input[placeholder="Например: Интерстеллар"]'
    );

    await title.setValue("Не потерять");
    vi.mocked(api.get).mockResolvedValueOnce({ data: { enabled: true } });
    await wrapper.get(".cm-offline button").trigger("click");
    await flushPromises();
    await vi.advanceTimersByTimeAsync(299);
    expect(wrapper.get(".tvdb-search-skeleton").isVisible()).toBe(true);
    await vi.advanceTimersByTimeAsync(1);
    expect(wrapper.get('form[aria-label="Поиск TheTVDB"]').isVisible()).toBe(
      true
    );

    await wrapper.get(".cm-modes button:last-child").trigger("click");
    expect(title.element.value).toBe("Не потерять");
    expect(title.isVisible()).toBe(true);
    wrapper.unmount();
  });

  it("показывает шиммер минимум 300 мс при быстром ответе каталога", async () => {
    vi.useFakeTimers();
    vi.mocked(api.get).mockResolvedValueOnce({ data: { enabled: true } });

    const wrapper = render(false, 80);
    const skeleton = ".tvdb-search-skeleton";
    const search = 'form[aria-label="Поиск TheTVDB"]';

    expect(wrapper.find(skeleton).exists()).toBe(true);
    await flushPromises();
    await vi.advanceTimersByTimeAsync(299);
    expect(wrapper.find(skeleton).exists()).toBe(true);
    expect(wrapper.find(search).exists()).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(wrapper.find(skeleton).exists()).toBe(false);
    expect(wrapper.get(search).isVisible()).toBe(true);
    expect(wrapper.find("[data-year]").exists()).toBe(false);
    wrapper.unmount();
  });

  it("после медленного ответа сразу открывает поиск и сохраняет ручной черновик", async () => {
    vi.useFakeTimers();

    let finish!: (response: { data: { enabled: boolean } }) => void;

    vi.mocked(api.get).mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      })
    );

    const wrapper = render();
    const manualForm = wrapper.get<HTMLFormElement>("form.cm-form");

    await vi.advanceTimersByTimeAsync(500);
    expect(manualForm.element.style.display).toBe("none");

    expect(wrapper.find('form[aria-label="Поиск TheTVDB"]').exists()).toBe(
      false
    );

    expect(
      wrapper
        .get('[role="status"][aria-label="Загрузка"] .tvdb-search-skeleton')
        .isVisible()
    ).toBe(true);

    finish({ data: { enabled: true } });
    await flushPromises();

    expect(
      wrapper.find('[role="status"][aria-label="Загрузка"]').exists()
    ).toBe(false);

    expect(
      wrapper.get('input[aria-label="Название для поиска"]').isVisible()
    ).toBe(true);

    expect(manualForm.element.style.display).toBe("none");

    await wrapper
      .findAll('[aria-label="Способ добавления"] button')
      .find((b) => b.text() === "Вручную")!
      .trigger("click");

    expect(manualForm.element.style.display).not.toBe("none");
    await flushPromises();

    const calendar = wrapper.get("[data-year]");

    await calendar.setValue("2024-01-01");

    await wrapper
      .get('input[placeholder="Например: Интерстеллар"]')
      .setValue("Черновик");

    await wrapper
      .findAll('[aria-label="Способ добавления"] button')
      .find((b) => b.text() === "TheTVDB")!
      .trigger("click");

    await wrapper
      .findAll('[aria-label="Способ добавления"] button')
      .find((b) => b.text() === "Вручную")!
      .trigger("click");

    expect(
      (
        wrapper.get('input[placeholder="Например: Интерстеллар"]')
          .element as HTMLInputElement
      ).value
    ).toBe("Черновик");

    expect(wrapper.get("[data-year]").element).toBe(calendar.element);
    expect(wrapper.get<HTMLInputElement>("[data-year]").element.value).toBe(
      "2024-01-01"
    );

    wrapper.unmount();
  });

  it("показывает пять типов и не отправляет форму с пропущенным выбором", async () => {
    mocks.create.mockClear();

    const wrapper = render();

    await wrapper
      .get('input[placeholder="Например: Интерстеллар"]')
      .setValue("Новый тайтл");

    await wrapper.get("textarea").setValue("Описание");
    for (const label of ["Фильм", "Сериал", "Аниме", "Мультфильм", "ТВ-шоу"]) {
      expect(
        wrapper.findAll("button").some((button) => button.text() === label)
      ).toBe(true);
    }

    await wrapper.get("form").trigger("submit");
    await flushPromises();
    expect(mocks.create).not.toHaveBeenCalled();
    expect(wrapper.text()).toContain("Выберите, что добавляете");
    wrapper.unmount();
  });

  it("передаёт аниме-сериал с прежним признаком серийности", async () => {
    mocks.create.mockReset().mockResolvedValue({ id: "movie-id" });
    mocks.fetch.mockResolvedValue(undefined);

    const wrapper = render();

    await wrapper
      .get('input[placeholder="Например: Интерстеллар"]')
      .setValue("Новое аниме");

    await wrapper.get("textarea").setValue("Описание");

    const anime = wrapper
      .findAll("button")
      .find((button) => button.text() === "Аниме");

    expect(anime).toBeDefined();
    await anime!.trigger("click");
    await wrapper.get('select[aria-label="Страны"]').setValue(["CN"]);
    await wrapper
      .findAll("button")
      .find((button) => button.text() === "Драма")!
      .trigger("click");

    await wrapper.get("form").trigger("submit");
    await flushPromises();
    expect(mocks.create).not.toHaveBeenCalled();
    await wrapper
      .get('[aria-label="Формат"]')
      .findAll("button")
      .find((button) => button.text() === "Сериал")!
      .trigger("click");

    await wrapper.get('input[aria-label="Количество сезонов"]').setValue("2");
    await wrapper.get('input[aria-label="Количество эпизодов"]').setValue("24");
    await wrapper
      .get('button[aria-label="Увеличить: Количество эпизодов"]')
      .trigger("click");

    expect(mocks.create).not.toHaveBeenCalled();
    await wrapper.get('input[aria-label="Количество сезонов"]').setValue("003");
    await wrapper.get("form").trigger("submit");
    await flushPromises();
    expect(mocks.create).not.toHaveBeenCalled();
    expect(
      (
        wrapper.get('input[aria-label="Количество сезонов"]')
          .element as HTMLInputElement
      ).value
    ).toBe("003");

    await wrapper.get('input[aria-label="Количество сезонов"]').setValue("2");
    await wrapper.get("form").trigger("submit");
    await flushPromises();
    expect(mocks.create.mock.calls[0][0]).toMatchObject({
      contentKind: "ANIME",
      isSerial: true,
      title: "Новое аниме",
      countryCodes: ["CN"],
      seasonCount: 2,
      episodeCount: 25,
    });

    wrapper.unmount();
  });

  it("передаёт личные параметры вместе с фильмом без второго запроса записи", async () => {
    mocks.create.mockReset().mockResolvedValue({ id: "movie-id" });
    mocks.addPersonal.mockResolvedValue({});
    mocks.fetch.mockResolvedValue(undefined);

    const wrapper = render();

    await wrapper
      .get('input[placeholder="Например: Интерстеллар"]')
      .setValue("Новый фильм");

    await chooseFilm(wrapper);
    await wrapper.get("textarea").setValue("Описание фильма");
    await wrapper.get("button.cm-pill--more").trigger("click");
    await wrapper
      .findAll("button")
      .find((button) => button.text() === "Научная фантастика")!
      .trigger("click");

    await wrapper.get("form").trigger("submit");
    await flushPromises();
    expect(mocks.create.mock.calls[0][0]).toMatchObject({
      title: "Новый фильм",
      description: "Описание фильма",
      actorIds: [],
      genres: ["DRAMA", "Sci_fi"],
      collection: {
        watchStatus: "NOT_STARTED",
        personalRate: null,
        seeLater: false,
      },
    });

    expect(mocks.addPersonal).not.toHaveBeenCalled();
    wrapper.unmount();
  });

  it("не отправляет фильм пока новый актёр не получил ID", async () => {
    mocks.create.mockClear();

    let finish!: (actor: { id: string }) => void;

    mocks.addActor.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      })
    );

    const wrapper = render();

    await chooseFilm(wrapper);
    await wrapper
      .get('input[placeholder="Например: Интерстеллар"]')
      .setValue("Новый фильм");

    await wrapper.get("textarea").setValue("Описание фильма");
    wrapper
      .get(".cm-actors")
      .getComponent({ name: "ASelect" })
      .vm.$emit("change", ["Новый актёр"]);

    await wrapper.get("form").trigger("submit");
    expect(mocks.create).not.toHaveBeenCalled();
    finish({ id: "00000000-0000-4000-8000-000000000000" });
    await flushPromises();
    await wrapper.get("form").trigger("submit");
    await flushPromises();
    expect(mocks.create.mock.calls[0][0].actorIds).toEqual([
      "00000000-0000-4000-8000-000000000000",
    ]);

    wrapper.unmount();
  });
});

describe("Необязательный постер", () => {
  let wrapper: ReturnType<typeof render>;

  afterEach(() => {
    wrapper?.unmount();
    vi.unstubAllGlobals();
  });

  const choosePoster = async (): Promise<void> => {
    const NativeURL = URL;

    vi.stubGlobal(
      "URL",
      class extends NativeURL {
        static createObjectURL() {
          return "blob:poster-test";
        }
        static revokeObjectURL() {}
      }
    );

    mocks.upload.mockResolvedValue({
      id: "poster-id",
      url: "https://media.example.test/poster.webp",
      thumbnailUrl: "https://media.example.test/thumbnail.webp",
      width: 800,
      height: 1200,
      byteSize: 1024,
    });

    mocks.discard.mockResolvedValue(undefined);

    const input = wrapper.get('input[type="file"]');

    Object.defineProperty(input.element, "files", {
      value: [new File(["poster"], "poster.png", { type: "image/png" })],
      configurable: true,
    });

    await input.trigger("change");
    await flushPromises();
  };

  it("сохраняет ошибки обязательных полей после загрузки и удаления необязательного постера", async () => {
    wrapper = render(true);
    await wrapper.get("form").trigger("submit");
    await vi.waitFor(() => {
      expect(wrapper.text()).toContain("Введите название");
    });

    await choosePoster();
    await vi.waitFor(() => {
      expect(wrapper.text()).not.toContain(
        "Выберите изображение или вставьте ссылку"
      );
    });

    expect(wrapper.text()).toContain("Введите название");
    expect(wrapper.text()).toContain("Добавьте описание");

    const removeButton = wrapper
      .findAll("button")
      .find((button) => button.text() === "Убрать изображение");

    expect(removeButton).toBeDefined();
    await removeButton!.trigger("click");
    await wrapper.get("form").trigger("submit");
    await vi.waitFor(() => {
      expect(wrapper.text()).not.toContain(
        "Выберите изображение или вставьте ссылку"
      );

      expect(wrapper.text()).toContain("Добавьте описание");
    });
  });

  it("сохраняет заполненную форму без постера, не отправляя фиктивный URL", async () => {
    mocks.create.mockReset().mockResolvedValue({ id: "movie-id" });
    mocks.fetch.mockResolvedValue(undefined);
    wrapper = render(true);
    await wrapper
      .get('input[placeholder="Например: Интерстеллар"]')
      .setValue("Без постера");

    await chooseFilm(wrapper);
    await wrapper.get("textarea").setValue("Описание фильма");
    await wrapper.get("form").trigger("submit");
    await vi.waitFor(() => expect(mocks.create).toHaveBeenCalledOnce());
    expect(mocks.create.mock.calls[0][0].imageUrl).toBeUndefined();
    expect(mocks.create.mock.calls[0][0].posterAssetId).toBeUndefined();
  });

  it("не показывает ошибку постера при очистке успешно сохранённой формы", async () => {
    mocks.create.mockReset().mockResolvedValue({ id: "movie-id" });
    mocks.fetch.mockResolvedValue(undefined);
    wrapper = render(true);
    await wrapper
      .get('input[placeholder="Например: Интерстеллар"]')
      .setValue("Новый фильм");

    await chooseFilm(wrapper);
    await wrapper.get("textarea").setValue("Описание фильма");
    await choosePoster();
    await wrapper.get("form").trigger("submit");
    await vi.waitFor(() => {
      expect(mocks.create).toHaveBeenCalledOnce();
      expect(
        wrapper.get('img[alt="Предпросмотр постера"]').attributes("src")
      ).toMatch(/^data:image\/svg\+xml/);
    });

    expect(wrapper.text()).not.toContain(
      "Выберите изображение или вставьте ссылку"
    );
  });
});

async function chooseFilm(wrapper: ReturnType<typeof render>): Promise<void> {
  await wrapper
    .findAll("button")
    .find((button) => button.text() === "Фильм")!
    .trigger("click");

  await wrapper
    .findAll("button")
    .find((button) => button.text() === "Драма")!
    .trigger("click");

  await wrapper.get('select[aria-label="Страны"]').setValue(["US"]);
}

function render(realForm = false, renderTime = 0) {
  if (realForm) {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: false,
      media: query,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
  }

  return mount(CreateMovie, {
    global: {
      components: { AForm: Form, AFormItem: Form.Item },
      stubs: {
        AppBackButton: renderTime
          ? {
              beforeMount: () => vi.advanceTimersByTime(renderTime),
              template: "<button/>",
            }
          : true,
        BaseIcon: true,
        WatchStatusSelect: true,
        ...(realForm
          ? {}
          : {
              AForm: {
                emits: ["finish"],
                methods: { resetFields: vi.fn() },
                template:
                  "<form @submit.prevent=\"$emit('finish')\"><slot/></form>",
              },
              AFormItem: { template: "<div><slot/></div>" },
            }),
        "a-input": {
          props: ["value", "placeholder", "size"],
          emits: ["update:value"],
          template:
            '<input :value="value" :placeholder="placeholder" @input="$emit(\'update:value\', $event.target.value)"/>',
        },
        "a-textarea": {
          props: ["value"],
          emits: ["update:value"],
          template:
            '<textarea :value="value" @input="$emit(\'update:value\', $event.target.value)"/>',
        },
        "a-button": { template: "<button><slot/></button>" },
        "a-select": {
          name: "ASelect",
          props: ["value", "options"],
          emits: ["update:value", "change"],
          template: `<select multiple :aria-label="options?.length ? 'Страны' : 'Актёры'" :value="value" @change="$emit('update:value', Array.from($event.target.selectedOptions).map(option => option.value))"><option v-for="option in options" :key="option.value" :value="option.value">{{ option.label }}</option></select>`,
        },
        "a-select-option": true,
        "a-switch": true,
        "a-rate": true,
      },
    },
  });
}
