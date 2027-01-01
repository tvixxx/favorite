import { flushPromises, mount } from "@vue/test-utils";
import { describe, expect, it, vi, beforeEach } from "vitest";
import TvdbAdd from "./TvdbAdd.vue";

const api = vi.hoisted(() => ({
  searchTvdb: vi.fn(),
  previewTvdb: vi.fn(),
  matchTvdbActor: vi.fn(),
  importTvdb: vi.fn(),
}));

vi.mock("@/services/tvdb", () => api);
vi.mock("@/services/api", () => ({ getApiResponseMessage: () => undefined }));

const candidate = {
  id: "247824",
  type: "series",
  title: "",
  titleEn: "The Voice",
  originalTitle: "The Voice",
  aliases: [],
  year: 2011,
  posterUrl: null,
  localMovieId: null,
  inCollection: false,
};
const preview = {
  ...candidate,
  title: "Голос США",
  description: "English description",
  descriptionLanguage: "en",
  contentKind: "TV_SHOW",
  isSerial: true,
  countryCodes: ["US"],
  genres: ["MUSICAL"],
  unmappedGenres: [],
  actors: [],
  seasonCount: null,
  episodeCount: null,
  localMatches: [],
};

function render(isAdmin = false) {
  return mount(TvdbAdd, {
    props: { userId: "owner", sessionRevision: 0, isAdmin },
    attachTo: document.body,
    global: {
      stubs: {
        MoviePoster: true,
        BaseModal: {
          template: '<div><slot name="body"/><slot name="footer"/></div>',
        },
        ImagePicker: {
          template: `<button type="button" data-photo-test @click="$emit('update:modelValue',{assetId:'new-photo',url:'/photo'})">Фото</button>`,
        },
        WatchStatusSelect: true,
        CountryFilter: true,
        RouterLink: { template: "<a><slot /></a>" },
      },
    },
  });
}

async function search(wrapper: ReturnType<typeof render>) {
  await wrapper
    .get('input[aria-label="Название для поиска"]')
    .setValue("The Voice");

  await wrapper.get('form[aria-label="Поиск TheTVDB"]').trigger("submit");
  await flushPromises();
}

beforeEach(() => {
  vi.resetAllMocks();
  api.searchTvdb.mockResolvedValue([candidate]);
  api.previewTvdb.mockResolvedValue(preview);
  api.matchTvdbActor.mockResolvedValue([]);
});

describe("Добавление из TheTVDB через интерфейс", () => {
  it("оставляет доступными фильтры, показывает результат целиком и возвращает фокус после проверки", async () => {
    const wrapper = render();
    const toggle = wrapper.get('button[aria-label="Формат и год"]');

    expect(toggle.attributes("aria-expanded")).toBe("false");
    await toggle.trigger("click");
    expect(toggle.attributes("aria-expanded")).toBe("true");
    await search(wrapper);

    const row = wrapper.get("[data-tvdb-select]");

    expect(row.text()).toContain("The Voice");
    expect(row.text()).toContain("2011");
    expect(row.text()).not.toContain("·");
    await row.trigger("click");
    await flushPromises();
    expect(document.activeElement).toBe(
      wrapper.get(".tvdb-confirm h1").element
    );

    await wrapper.get(".tvdb-confirm").trigger("keydown", { key: "Escape" });
    await flushPromises();
    expect(document.activeElement).toBe(
      wrapper.get("[data-tvdb-select]").element
    );

    expect(api.searchTvdb).toHaveBeenCalledOnce();
    wrapper.unmount();
  });

  it("открывает готовые данные для чтения и позволяет исправить их без повторного запроса", async () => {
    api.previewTvdb.mockResolvedValueOnce({
      ...preview,
      descriptionLanguage: "ru",
    });

    const wrapper = render();

    await search(wrapper);
    await wrapper.get("[data-tvdb-select]").trigger("click");
    await flushPromises();

    const edit = wrapper.get('button[aria-controls="tvdb-edit"]');

    expect(edit.attributes("aria-expanded")).toBe("false");
    await edit.trigger("click");

    const title = wrapper.get(
      'input[aria-label="Название для русского интерфейса"]'
    );

    await title.setValue("Мой голос");
    await edit.trigger("click");
    expect(wrapper.get(".tvdb-confirm h1").text()).toBe("Мой голос");
    expect(api.previewTvdb).toHaveBeenCalledOnce();
    wrapper.unmount();
  });

  it("не отправляет повторный импорт до ответа на первый запрос", async () => {
    api.importTvdb.mockReturnValueOnce(new Promise(() => {}));

    const wrapper = render();

    await search(wrapper);
    await wrapper.get("[data-tvdb-select]").trigger("click");
    await flushPromises();

    const form = wrapper.get(".tvdb-confirm");

    await Promise.all([form.trigger("submit"), form.trigger("submit")]);
    expect(api.importTvdb).toHaveBeenCalledOnce();
    wrapper.unmount();
  });

  it("передаёт выбранный формат через общий селект", async () => {
    const wrapper = render();

    await wrapper.get(".ant-select-selector").trigger("mousedown");
    await flushPromises();

    const films = Array.from(
      document.querySelectorAll<HTMLElement>(".ant-select-item-option")
    ).find((option) => option.textContent?.trim() === "Фильмы");

    expect(films).toBeDefined();
    films!.click();
    await flushPromises();
    await search(wrapper);
    expect(api.searchTvdb.mock.calls[0][1]).toBe("movie");
    expect(wrapper.find("select").exists()).toBe(false);
    wrapper.unmount();
  });

  it("не отправляет поиск с неверным годом вместо прежнего допустимого значения", async () => {
    const wrapper = render();

    await wrapper
      .get('input[aria-label="Название для поиска"]')
      .setValue("Сериал");

    await wrapper
      .get('input[aria-label="Год, необязательно"]')
      .setValue("1995");

    await wrapper.get('input[aria-label="Год, необязательно"]').setValue("003");
    await wrapper.get('form[aria-label="Поиск TheTVDB"]').trigger("submit");
    await flushPromises();
    expect(api.searchTvdb).not.toHaveBeenCalled();
    expect(wrapper.text()).toContain("Укажите год из 4 цифр");
    wrapper.unmount();
  });

  it("меняет язык описания через общий селект и сохраняет выбранный язык", async () => {
    const wrapper = render();

    await search(wrapper);
    await wrapper.get("button[data-tvdb-select]").trigger("click");
    await flushPromises();
    expect(wrapper.find('select[aria-label="Язык описания"]').exists()).toBe(
      false
    );

    await wrapper.get(".ant-select-selector").trigger("mousedown");
    await flushPromises();

    const russian = Array.from(
      document.querySelectorAll<HTMLElement>(".ant-select-item-option")
    ).find((option) => option.textContent?.trim() === "Русский");

    expect(russian).toBeDefined();
    russian!.click();
    await flushPromises();
    expect(wrapper.text()).toContain("Описание на русском");
    api.importTvdb.mockResolvedValueOnce({
      movieId: "saved",
      alreadyInCollection: false,
    });

    await wrapper
      .get('form[aria-label="Подтверждение импорта"]')
      .trigger("submit");

    await flushPromises();
    expect(api.importTvdb.mock.calls[0][0].descriptionLanguage).toBe("ru");
    wrapper.unmount();
  });

  it("показывает подтверждение отдельной карточки только администратору", async () => {
    const wrapper = render();

    await search(wrapper);
    await wrapper.get("button[data-tvdb-select]").trigger("click");
    await flushPromises();
    expect(wrapper.text()).not.toContain(
      "Совпадение названий для администратора"
    );

    expect(wrapper.find('input[type="checkbox"]').exists()).toBe(false);
    await wrapper.setProps({ isAdmin: true });
    expect(wrapper.text()).toContain("Совпадение названий для администратора");

    expect(wrapper.text()).toContain("Причина сохранится в журнале действий");
    wrapper.unmount();
  });

  it("использует общий выбор типа и не позволяет изменить формат источника", async () => {
    const wrapper = render();

    await search(wrapper);
    await wrapper.get("button[data-tvdb-select]").trigger("click");
    await flushPromises();

    const film = wrapper
      .findAll('[aria-label="Что добавляем"] button')
      .find((button) => button.text() === "Фильм");

    expect(film).toBeDefined();
    expect(film!.attributes("disabled")).toBeDefined();

    const anime = wrapper
      .findAll('[aria-label="Что добавляем"] button')
      .find((button) => button.text() === "Аниме")!;

    await anime.trigger("click");
    api.importTvdb.mockResolvedValueOnce({
      movieId: "saved",
      alreadyInCollection: false,
    });

    await wrapper
      .get('form[aria-label="Подтверждение импорта"]')
      .trigger("submit");

    await flushPromises();
    expect(api.importTvdb.mock.calls[0][0]).toMatchObject({
      type: "series",
      contentKind: "ANIME",
    });

    wrapper.unmount();
  });

  it("редактирует имя и фото в черновике, отменяет и сохраняет только при добавлении фильма", async () => {
    const actor = {
      id: "327534",
      name: "Jason Statham",
      canEdit: true,
      isLinked: true,
    };
    const foreign = { id: "40", name: "Other Actor", canEdit: false };

    api.previewTvdb.mockResolvedValue({ ...preview, actors: [actor, foreign] });
    api.importTvdb.mockResolvedValue({
      movieId: "movie-1",
      alreadyInCollection: false,
    });

    const wrapper = render();

    await search(wrapper);
    await wrapper.get("button[data-tvdb-select]").trigger("click");
    await flushPromises();

    const edit = () =>
      wrapper
        .get('button[aria-label="Изменить актёра Jason Statham"]')
        .trigger("click");
    const name = () =>
      wrapper.get('input[aria-label="Имя и фамилия на русском"]');

    expect(
      wrapper.find('button[aria-label="Изменить актёра Other Actor"]').exists()
    ).toBe(false);

    await edit();
    await name().setValue("Отменить это");
    await wrapper.get("[data-actor-cancel]").trigger("click");
    expect(wrapper.text()).not.toContain("Отменить это");
    await edit();
    expect((name().element as HTMLInputElement).value).toBe("");
    await name().setValue("Джейсон Стэйтем");
    await wrapper.get("[data-photo-test]").trigger("click");
    await wrapper.get("[data-actor-apply]").trigger("click");
    expect(api.importTvdb).not.toHaveBeenCalled();
    await wrapper
      .get('button[aria-label="Обновить переводы актёров"]')
      .trigger("click");

    await flushPromises();
    expect(wrapper.text()).toContain("Джейсон Стэйтем (Jason Statham)");
    expect(api.matchTvdbActor).not.toHaveBeenCalled();
    expect(wrapper.get('[role="status"]').text()).toContain("1 из 2");
    expect(wrapper.get('[role="status"]').text()).toContain(
      "автор или администратор"
    );

    await wrapper
      .get('form[aria-label="Подтверждение импорта"]')
      .trigger("submit");

    expect(api.importTvdb.mock.calls[0][0].actorEdits).toEqual([
      {
        personId: "327534",
        name: "Джейсон Стэйтем",
        imageAssetId: "new-photo",
      },
    ]);

    wrapper.unmount();
  });

  it("проверяет введённое имя и предлагает связать ручную карточку до импорта", async () => {
    api.previewTvdb.mockResolvedValue({
      ...preview,
      actors: [
        { id: "12", name: "Hugh Grant" },
        { id: "13", name: "John Doe" },
      ],
    });

    const match = {
      personId: "12",
      actorId: "manual",
      name: "Хью Грант",
      movies: ["Ноттинг Хилл"],
    };

    api.matchTvdbActor
      .mockRejectedValueOnce(new Error("network"))
      .mockResolvedValueOnce([match]);

    api.importTvdb.mockResolvedValue({
      movieId: "movie-2",
      alreadyInCollection: false,
    });

    const wrapper = render();

    await search(wrapper);
    await wrapper.get("button[data-tvdb-select]").trigger("click");
    await flushPromises();
    await wrapper
      .get('button[aria-label="Изменить актёра Hugh Grant"]')
      .trigger("click");

    const name = wrapper.get('input[aria-label="Имя и фамилия на русском"]');

    await name.setValue("Хью Грант");
    await wrapper.get("[data-actor-apply]").trigger("click");
    await flushPromises();
    expect(wrapper.text()).toContain("Не удалось проверить совпадения");
    expect((name.element as HTMLInputElement).value).toBe("Хью Грант");
    await wrapper.get("[data-actor-apply]").trigger("click");
    await flushPromises();
    expect(api.matchTvdbActor).toHaveBeenLastCalledWith(
      "12",
      "Хью Грант",
      expect.any(AbortSignal)
    );

    await wrapper
      .get('button[aria-label="Обновить переводы актёров"]')
      .trigger("click");

    await flushPromises();
    expect(wrapper.text()).toContain("Ноттинг Хилл");

    const form = wrapper.get('form[aria-label="Подтверждение импорта"]');

    await form.trigger("submit");
    expect(api.importTvdb).not.toHaveBeenCalled();
    await wrapper.get('input[value="manual"]').setValue();
    await form.trigger("submit");
    expect(api.importTvdb.mock.calls[0][0]).toMatchObject({
      actorLinks: [{ personId: "12", actorId: "manual" }],
      actorEdits: [{ personId: "12", name: "Хью Грант" }],
    });

    wrapper.unmount();
  });

  it("повторяет проверку переводов выбранного состава без потери исправленного заголовка", async () => {
    api.previewTvdb
      .mockResolvedValueOnce({
        ...preview,
        actors: [{ id: "12", name: "Yuichi Nakamura" }],
      })
      .mockResolvedValueOnce({
        ...preview,
        actors: [
          { id: "12", name: "Юити Накамура", originalName: "Yuichi Nakamura" },
        ],
      });

    const wrapper = render();

    await search(wrapper);
    await wrapper.get("button[data-tvdb-select]").trigger("click");
    await flushPromises();

    const title = wrapper.get(
      'input[aria-label="Название для русского интерфейса"]'
    );

    await title.setValue("Мой заголовок");
    await wrapper
      .get('button[aria-label="Обновить переводы актёров"]')
      .trigger("click");

    await flushPromises();
    expect(wrapper.text()).toContain("Юити Накамура (Yuichi Nakamura)");
    expect((title.element as HTMLInputElement).value).toBe("Мой заголовок");
    expect(api.previewTvdb.mock.calls[1][2]).toBe(1);
    wrapper.unmount();
  });

  it("связывает совпавшее имя с ручной записью только после явного выбора", async () => {
    api.previewTvdb.mockResolvedValueOnce({
      ...preview,
      actors: [
        { id: "81", name: "Кевин Костнер", originalName: "Kevin Costner" },
      ],
      actorMatches: [
        {
          personId: "81",
          actorId: "manual",
          name: "Кевин Костнер",
          movies: ["Йеллоустоун"],
        },
      ],
    });

    api.importTvdb.mockResolvedValue({
      movieId: "saved",
      alreadyInCollection: false,
    });

    const wrapper = render();

    await search(wrapper);
    await wrapper.get("button[data-tvdb-select]").trigger("click");
    await flushPromises();

    const form = wrapper.get('form[aria-label="Подтверждение импорта"]');

    await form.trigger("submit");
    expect(api.importTvdb).not.toHaveBeenCalled();
    expect(wrapper.text()).toContain("Йеллоустоун");
    await wrapper.get('input[value="manual"]').setValue();
    await form.trigger("submit");
    expect(api.importTvdb.mock.calls[0][0].actorLinks).toEqual([
      { personId: "81", actorId: "manual" },
    ]);

    wrapper.unmount();
  });

  it("сначала выбирает 15 актёров, расширяет на 10 и переключает весь состав без потери выбора", async () => {
    api.previewTvdb.mockResolvedValueOnce({
      ...preview,
      actors: Array.from({ length: 58 }, (_, i) => ({
        id: String(i + 1),
        name: `Актёр ${i + 1}`,
      })),
    });

    const wrapper = render();

    await search(wrapper);
    await wrapper.get("button[data-tvdb-select]").trigger("click");
    await flushPromises();
    expect(wrapper.text()).toContain("Актёры 15 из 58");
    await wrapper
      .findAll("button")
      .find((button) => button.text() === "Добавить ещё 10")!
      .trigger("click");

    expect(wrapper.text()).toContain("Актёры 25 из 58");
    await wrapper.get('input[aria-label="Весь состав"]').setValue(true);
    expect(wrapper.text()).toContain("Актёры 58 из 58");
    await wrapper.get('input[aria-label="Весь состав"]').setValue(false);
    expect(wrapper.text()).toContain("Актёры 25 из 58");
    api.importTvdb.mockResolvedValueOnce({
      movieId: "saved",
      alreadyInCollection: false,
    });

    await wrapper
      .get('form[aria-label="Подтверждение импорта"]')
      .trigger("submit");

    await flushPromises();
    expect(api.importTvdb.mock.calls[0][0].actorLimit).toBe(25);
    wrapper.unmount();
  });

  it("позволяет выбрать Приключения и передаёт этот жанр при подтверждении", async () => {
    api.importTvdb.mockResolvedValueOnce({
      movieId: "saved",
      alreadyInCollection: false,
    });

    const wrapper = render();

    await search(wrapper);
    await wrapper.get("button[data-tvdb-select]").trigger("click");
    await flushPromises();

    const button = wrapper
      .findAll("button")
      .find((item) => item.text() === "Приключения");

    expect(button).toBeDefined();
    await button!.trigger("click");
    await wrapper
      .get('form[aria-label="Подтверждение импорта"]')
      .trigger("submit");

    await flushPromises();
    expect(api.importTvdb.mock.calls[0][0].genres).toEqual([
      "MUSICAL",
      "ADVENTURE",
    ]);

    wrapper.unmount();
  });

  it("позволяет очистить необязательный счётчик перед подтверждением", async () => {
    api.importTvdb.mockResolvedValueOnce({
      movieId: "saved",
      alreadyInCollection: false,
    });

    const wrapper = render();

    await search(wrapper);
    await wrapper.get("button[data-tvdb-select]").trigger("click");
    await flushPromises();
    await wrapper
      .get('input[aria-label="Просмотрено серий — всего"]')
      .setValue("5");

    await wrapper
      .get('input[aria-label="Просмотрено серий — всего"]')
      .setValue("");

    await wrapper
      .get('form[aria-label="Подтверждение импорта"]')
      .trigger("submit");

    await flushPromises();
    expect(api.importTvdb).toHaveBeenCalledOnce();
    expect(
      api.importTvdb.mock.calls[0][0].collection.currentEpisode
    ).toBeUndefined();

    wrapper.unmount();
  });

  it("не создаёт карточку при поиске и выборе, явно показывает язык и неизвестное число серий", async () => {
    const wrapper = render();

    await search(wrapper);
    await wrapper.get("button[data-tvdb-select]").trigger("click");
    await flushPromises();
    expect(wrapper.text()).toContain("Описание на английском");
    expect(wrapper.text()).toContain("Количество серий неизвестно");
    expect(api.importTvdb).not.toHaveBeenCalled();
    wrapper.unmount();
  });

  it("после ошибки сохраняет правки и позволяет повторить подтверждение", async () => {
    api.importTvdb
      .mockRejectedValueOnce(new Error("network"))
      .mockResolvedValueOnce({ movieId: "saved", alreadyInCollection: false });

    const wrapper = render();

    await search(wrapper);
    await wrapper.get("button[data-tvdb-select]").trigger("click");
    await flushPromises();
    await wrapper
      .get('input[aria-label="Название для русского интерфейса"]')
      .setValue("Голос Америки");

    await wrapper
      .get('form[aria-label="Подтверждение импорта"]')
      .trigger("submit");

    await flushPromises();
    expect(
      (
        wrapper.get('input[aria-label="Название для русского интерфейса"]')
          .element as HTMLInputElement
      ).value
    ).toBe("Голос Америки");

    await wrapper
      .get('form[aria-label="Подтверждение импорта"]')
      .trigger("submit");

    await flushPromises();
    expect(api.importTvdb.mock.calls[1][0]).toMatchObject({
      title: "Голос Америки",
      descriptionLanguage: "en",
      collection: { seeLater: true },
    });

    expect(wrapper.text()).toContain("Добавлено в коллекцию");
    expect(wrapper.get(".cm-success").text()).toContain("Голос Америки");
    wrapper.unmount();
  });

  it("переводит фокус на ошибку предпросмотра и повторяет выбор без нового поиска", async () => {
    api.previewTvdb.mockRejectedValueOnce(new Error("network"));

    const wrapper = render();

    await search(wrapper);
    await wrapper.get("[data-tvdb-select]").trigger("click");
    await flushPromises();

    const retry = wrapper.get('[role="alert"] button');

    expect(document.activeElement).toBe(retry.element);
    await retry.trigger("click");
    await flushPromises();
    expect(api.searchTvdb).toHaveBeenCalledOnce();
    expect(api.previewTvdb).toHaveBeenCalledTimes(2);
    expect(wrapper.get(".tvdb-confirm h1").text()).toBe(preview.title);
    wrapper.unmount();
  });

  it("игнорирует позднюю выдачу после смены сессии", async () => {
    let finish!: (data: unknown[]) => void;

    api.searchTvdb.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      })
    );

    const wrapper = render();

    await search(wrapper);
    await wrapper.setProps({ userId: "other", sessionRevision: 1 });
    finish([candidate]);
    await flushPromises();
    expect(wrapper.find("button[data-tvdb-select]").exists()).toBe(false);
    expect(wrapper.emitted("added")).toBeUndefined();
    wrapper.unmount();
  });

  it.each(["preview", "import"])(
    "не возвращает экран предыдущего пользователя после позднего %s",
    async (operation) => {
      const wrapper = render();
      let finish!: (data: unknown) => void;
      const pending = new Promise((resolve) => {
        finish = resolve;
      });

      await search(wrapper);
      if (operation === "preview") api.previewTvdb.mockReturnValueOnce(pending);
      else api.importTvdb.mockReturnValueOnce(pending);
      await wrapper.get("button[data-tvdb-select]").trigger("click");
      await flushPromises();
      if (operation === "import") {
        await wrapper
          .get('form[aria-label="Подтверждение импорта"]')
          .trigger("submit");
      }

      await wrapper.setProps({ userId: "other", sessionRevision: 1 });
      finish(
        operation === "preview"
          ? preview
          : { movieId: "saved", alreadyInCollection: false }
      );

      await flushPromises();
      expect(wrapper.find('form[aria-label="Поиск TheTVDB"]').exists()).toBe(
        true
      );

      expect(
        wrapper.find('form[aria-label="Подтверждение импорта"]').exists()
      ).toBe(false);

      expect(wrapper.text()).not.toContain("Добавлено в коллекцию");
      expect(wrapper.emitted("added")).toBeUndefined();
      wrapper.unmount();
    }
  );
});
