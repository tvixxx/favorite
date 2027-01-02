import { flushPromises, mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { reactive } from "vue";
import CollectionImportModal from "./CollectionImportModal.vue";

const mocks = vi.hoisted(() => ({ post: vi.fn() }));
const store = reactive({ userData: { id: "qa-user" }, sessionRevision: 0 });

vi.mock("@/services/api", () => ({
  default: { post: mocks.post },
  getApiResponseMessage: (error: {
    response?: { data?: { message?: string } };
  }) => error.response?.data?.message,
}));

vi.mock("@/state/state", () => ({ useMainStore: () => store }));

const content = JSON.stringify({
  version: 1,
  movies: [{ title: "Фильм", isSerial: false, watchStatus: "COMPLETED" }],
});
const preview = {
  valid: true,
  ready: 1,
  existing: 0,
  errors: 0,
  proof: "checked-proof",
  rows: [
    {
      row: 1,
      title: "Фильм",
      watchStatus: "COMPLETED",
      isFavorite: false,
      personalRate: 0,
      status: "ready",
      issue: "",
    },
  ],
};
const render = () =>
  mount(CollectionImportModal, {
    props: { modelValue: true },
    global: {
      stubs: {
        BaseModal: {
          props: ["modelValue"],
          template:
            '<section><slot name="title"/><slot name="body"/><slot name="footer"/></section>',
        },
      },
    },
  });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.post.mockReset();
  store.sessionRevision = 0;
});

async function startText() {
  const wrapper = render();

  await wrapper.get('[data-testid="import-text"]').trigger("click");

  return wrapper;
}

async function confirm(wrapper: ReturnType<typeof render>): Promise<void> {
  expect(wrapper.find('[data-testid="import-commit"]').exists()).toBe(false);
  await wrapper.get('[data-testid="import-continue"]').trigger("click");
  expect(
    wrapper.get('[data-testid="import-commit"]').attributes("disabled")
  ).toBeUndefined();
}

describe("Обязательная проверка перед импортом коллекции", () => {
  it("отправляет снимок версии 2 с прогрессом и датами на серверную проверку", async () => {
    const wrapper = await startText();
    const file = JSON.stringify({
      version: 2,
      movies: [
        {
          title: "Сериал",
          year: null,
          isSerial: true,
          contentKind: null,
          watchStatus: "WATCHING",
          personalRate: null,
          isFavorite: false,
          seeLater: true,
          currentSeason: 2,
          currentEpisode: 3,
          addedAt: "2020-01-01T00:00:00Z",
          startedAt: null,
          completedAt: null,
          lastWatchedAt: null,
          droppedAt: null,
        },
      ],
    });

    mocks.post.mockResolvedValueOnce({ data: preview });
    await wrapper.get("textarea").setValue(file);
    await wrapper.get('[data-testid="import-check"]').trigger("click");
    await flushPromises();
    expect(mocks.post).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ content: file, format: "json" }),
      expect.any(Object)
    );

    expect(wrapper.text()).toContain("Будет добавлен");
    wrapper.unmount();
  });

  it("требует повторную проверку после явного выбора одноимённой карточки", async () => {
    const wrapper = await startText();

    await wrapper.get("textarea").setValue(content);
    mocks.post.mockResolvedValueOnce({
      data: {
        ...preview,
        valid: false,
        ready: 0,
        errors: 1,
        proof: null,
        rows: [
          {
            ...preview.rows[0],
            status: "error",
            issue: "Выберите карточку",
            candidates: [
              { id: "one", title: "Фильм", isSerial: false, year: 2020 },
              { id: "two", title: "Фильм", isSerial: false, year: 2024 },
            ],
          },
        ],
      },
    });

    await wrapper.get('[data-testid="import-check"]').trigger("click");
    await flushPromises();
    expect(wrapper.find('[data-testid="import-commit"]').exists()).toBe(false);
    expect(wrapper.find('[data-testid="import-continue"]').exists()).toBe(
      false
    );

    const choice = wrapper.get("#collection-import-match-1");
    const option = choice
      .findAll("option")
      .find((item) => item.text().includes("2020"));

    expect(option).toBeDefined();
    await choice.setValue(option!.attributes("value"));
    await flushPromises();
    expect(wrapper.find('[data-testid="import-commit"]').exists()).toBe(false);
    expect(wrapper.find('[data-testid="import-continue"]').exists()).toBe(
      false
    );

    mocks.post.mockResolvedValueOnce({ data: preview });
    await wrapper.get('[data-testid="import-check"]').trigger("click");
    await flushPromises();
    expect(mocks.post.mock.calls[1][1]).toMatchObject({
      matches: [{ row: 1, movieId: "one" }],
    });

    await confirm(wrapper);
    await wrapper.get('[data-testid="import-back"]').trigger("click");
    await wrapper.get('[data-testid="import-edit"]').trigger("click");
    await wrapper.get("textarea").setValue(content + " ");
    mocks.post.mockResolvedValueOnce({ data: preview });
    await wrapper.get('[data-testid="import-check"]').trigger("click");
    await flushPromises();
    expect(mocks.post.mock.calls[2][1].matches).toBeUndefined();
    wrapper.unmount();
  });

  it("показывает читаемый JSON по кнопке, сохраняя исходные данные и разрешение импорта", async () => {
    const wrapper = await startText();

    await wrapper.get("textarea").setValue(content);
    mocks.post.mockResolvedValue({ data: preview });
    await wrapper.get('[data-testid="import-check"]').trigger("click");
    await flushPromises();
    await wrapper.get('[data-testid="import-edit"]').trigger("click");
    await wrapper.get('[data-testid="import-readable"]').trigger("click");
    expect(wrapper.get('[data-testid="import-pretty"]').text()).toBe(
      JSON.stringify(JSON.parse(content), null, 2)
    );

    expect(
      wrapper.get('[data-testid="import-results"]').attributes("disabled")
    ).toBeUndefined();

    await wrapper.get('[data-testid="import-readable"]').trigger("click");
    expect(wrapper.get<HTMLTextAreaElement>("textarea").element.value).toBe(
      content
    );

    await wrapper.get('[data-testid="import-results"]').trigger("click");
    await confirm(wrapper);
    expect(mocks.post).toHaveBeenCalledTimes(1);

    wrapper.unmount();
  });

  it("показывает оба примера, не импортирует до проверки и сбрасывает разрешение при изменении файла", async () => {
    const wrapper = await startText();

    expect(wrapper.text()).toContain('"version": 1');
    expect(wrapper.text()).toContain("title,isSerial");

    const commit = () => wrapper.find('[data-testid="import-commit"]');

    expect(commit().exists()).toBe(false);
    await wrapper.get("textarea").setValue(content);
    mocks.post.mockResolvedValue({ data: preview });
    await wrapper.get('[data-testid="import-check"]').trigger("click");
    await flushPromises();
    expect(
      wrapper.get('[data-testid="import-continue"]').attributes("disabled")
    ).toBeUndefined();

    expect(wrapper.text()).toContain("Будет добавлен");
    await wrapper.get('[data-testid="import-edit"]').trigger("click");
    await wrapper.get("textarea").setValue(content + " ");
    expect(commit().exists()).toBe(false);
    expect(wrapper.find('[data-testid="import-results"]').exists()).toBe(false);
    expect(mocks.post).toHaveBeenCalledTimes(1);
    wrapper.unmount();
  });

  it("не отправляет невалидный JSON и слишком большой текст, игнорирует запоздалую проверку после редактирования", async () => {
    const wrapper = await startText();

    await wrapper.get("textarea").setValue("{broken");
    await wrapper.get('[data-testid="import-check"]').trigger("click");
    expect(mocks.post).not.toHaveBeenCalled();
    await wrapper.get("textarea").setValue("я".repeat(20000));
    await wrapper.get('[data-testid="import-check"]').trigger("click");
    expect(mocks.post).not.toHaveBeenCalled();

    let finish!: (value: unknown) => void;

    mocks.post.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      })
    );

    await wrapper.get("textarea").setValue(content);
    await wrapper.get('[data-testid="import-check"]').trigger("click");
    await wrapper.get("textarea").setValue(content + " ");
    finish({ data: preview });
    await flushPromises();
    expect(wrapper.find('[data-testid="import-commit"]').exists()).toBe(false);
    expect(wrapper.find('[data-testid="import-continue"]').exists()).toBe(
      false
    );

    wrapper.unmount();
  });

  it("отправляет ровно проверенные данные и подтверждение, показывает результат и обновляет коллекцию событием", async () => {
    const wrapper = await startText();

    await wrapper.get("textarea").setValue(content);
    mocks.post
      .mockResolvedValueOnce({ data: preview })
      .mockResolvedValueOnce({ data: { added: 1, skipped: 2 } });

    await wrapper.get('[data-testid="import-check"]').trigger("click");
    await flushPromises();
    await confirm(wrapper);
    await wrapper.get('[data-testid="import-commit"]').trigger("click");
    await flushPromises();
    expect(mocks.post.mock.calls[1][1]).toEqual({
      format: "json",
      content,
      proof: "checked-proof",
    });

    expect(wrapper.text()).toContain("Добавлено: 1");
    expect(wrapper.text()).toContain("Пропущено: 2");
    expect(wrapper.emitted("imported")).toHaveLength(1);
    wrapper.unmount();
  });

  it("при устаревшей проверке сохраняет текст и требует снова проверить", async () => {
    const wrapper = await startText();

    await wrapper.get("textarea").setValue(content);
    mocks.post.mockResolvedValueOnce({ data: preview }).mockRejectedValueOnce({
      response: { status: 409, data: { message: "Проверка устарела" } },
    });

    await wrapper.get('[data-testid="import-check"]').trigger("click");
    await flushPromises();
    await confirm(wrapper);
    await wrapper.get('[data-testid="import-commit"]').trigger("click");
    await flushPromises();
    expect(wrapper.find('[data-testid="import-commit"]').exists()).toBe(false);
    expect(wrapper.find('[data-testid="import-continue"]').exists()).toBe(
      false
    );

    expect(wrapper.get<HTMLTextAreaElement>("textarea").element.value).toBe(
      content
    );

    expect(wrapper.text()).toContain("Проверка устарела");
    wrapper.unmount();
  });

  it("после сетевой ошибки позволяет вручную повторить импорт того же проверенного снимка", async () => {
    const wrapper = await startText();

    await wrapper.get("textarea").setValue(content);
    mocks.post
      .mockResolvedValueOnce({ data: preview })
      .mockRejectedValueOnce(new Error("Network error"))
      .mockResolvedValueOnce({ data: { added: 1, skipped: 0 } });

    await wrapper.get('[data-testid="import-check"]').trigger("click");
    await flushPromises();
    await confirm(wrapper);
    await wrapper.get('[data-testid="import-commit"]').trigger("click");
    await flushPromises();
    expect(wrapper.emitted("imported")).toBeUndefined();
    expect(
      wrapper.get('[data-testid="import-commit"]').attributes("disabled")
    ).toBeUndefined();

    await wrapper.get('[data-testid="import-commit"]').trigger("click");
    await flushPromises();
    expect(mocks.post.mock.calls[2][1]).toEqual(mocks.post.mock.calls[1][1]);
    expect(wrapper.emitted("imported")).toHaveLength(1);
    wrapper.unmount();
  });

  it.each(["закрытия", "смены сессии"])(
    "не применяет поздний результат импорта после %s",
    async (reason) => {
      const wrapper = await startText();
      let finish!: (value: unknown) => void;

      await wrapper.get("textarea").setValue(content);
      mocks.post.mockResolvedValueOnce({ data: preview }).mockReturnValueOnce(
        new Promise((resolve) => {
          finish = resolve;
        })
      );

      await wrapper.get('[data-testid="import-check"]').trigger("click");
      await flushPromises();
      await confirm(wrapper);
      await wrapper.get('[data-testid="import-commit"]').trigger("click");

      const signal = mocks.post.mock.calls[1][2].signal as AbortSignal;

      if (reason === "закрытия") await wrapper.setProps({ modelValue: false });
      else store.sessionRevision++;
      expect(signal.aborted).toBe(true);
      finish({ data: { added: 1, skipped: 0 } });
      await flushPromises();
      await wrapper.setProps({ modelValue: true });
      expect(wrapper.emitted("imported")).toBeUndefined();
      expect(wrapper.text()).not.toContain("Импорт завершён");
      expect(wrapper.find('[data-testid="import-commit"]').exists()).toBe(
        false
      );

      expect(wrapper.find('[data-testid="import-continue"]').exists()).toBe(
        false
      );

      wrapper.unmount();
    }
  );

  it("предлагает файл первым, показывает ошибку без запроса и подставляет пример только по нажатию", async () => {
    const wrapper = render();

    expect(wrapper.get('input[type="file"]').attributes("accept")).toBe(
      ".csv,.json"
    );

    expect(wrapper.find("textarea").exists()).toBe(false);
    await wrapper.get('[data-testid="import-check"]').trigger("click");
    expect(wrapper.get('[role="alert"]').text()).toContain("Выберите файл");
    await wrapper.get('[data-testid="import-example"]').trigger("click");
    expect(
      JSON.parse(wrapper.get<HTMLTextAreaElement>("textarea").element.value)
    ).toMatchObject({ version: 1, movies: [{ title: "Начало" }] });

    expect(mocks.post).not.toHaveBeenCalled();
    wrapper.unmount();
  });

  it("при ошибке чтения другого файла сохраняет введённый текст и сбрасывает проверку", async () => {
    const wrapper = await startText();

    mocks.post.mockResolvedValueOnce({ data: preview });
    await wrapper.get("textarea").setValue(content);
    await wrapper.get('[data-testid="import-check"]').trigger("click");
    await flushPromises();
    await wrapper.get('[data-testid="import-edit"]').trigger("click");

    const picker = wrapper.get('input[type="file"]');

    Object.defineProperty(picker.element, "files", {
      value: [new File(["test"], "notes.txt")],
    });

    await picker.trigger("change");
    await flushPromises();
    expect(wrapper.get('[role="alert"]').text()).toContain(".csv");
    expect(wrapper.get<HTMLTextAreaElement>("textarea").element.value).toBe(
      content
    );

    expect(wrapper.find('[data-testid="import-results"]').exists()).toBe(false);
    expect(mocks.post).toHaveBeenCalledTimes(1);
    wrapper.unmount();
  });

  it("по истечении десяти минут возвращает к проверке и не отправляет запись", async () => {
    vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });

    const wrapper = await startText();

    try {
      mocks.post.mockResolvedValue({ data: preview });
      await wrapper.get("textarea").setValue(content);
      await wrapper.get('[data-testid="import-check"]').trigger("click");
      await flushPromises();
      await confirm(wrapper);
      await vi.advanceTimersByTimeAsync(600000);
      expect(wrapper.find('[data-testid="import-commit"]').exists()).toBe(
        false
      );

      expect(wrapper.get('[role="alert"]').text()).toContain("Срок проверки");
      expect(wrapper.get<HTMLTextAreaElement>("textarea").element.value).toBe(
        content
      );

      expect(mocks.post).toHaveBeenCalledTimes(1);
    } finally {
      wrapper.unmount();
      vi.useRealTimers();
    }
  });

  it("не даёт подтвердить партию только из существующих записей", async () => {
    const wrapper = await startText();

    mocks.post.mockResolvedValueOnce({
      data: {
        ...preview,
        ready: 0,
        existing: 1,
        rows: [{ ...preview.rows[0], status: "exists" }],
      },
    });

    await wrapper.get("textarea").setValue(content);
    await wrapper.get('[data-testid="import-check"]').trigger("click");
    await flushPromises();
    expect(wrapper.text()).toContain("Все записи уже есть");
    expect(wrapper.find('[data-testid="import-continue"]').exists()).toBe(
      false
    );

    expect(wrapper.find('[data-testid="import-commit"]').exists()).toBe(false);
    wrapper.unmount();
  });
});
