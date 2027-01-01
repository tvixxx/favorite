import { nextTick } from "vue";
import { Button } from "ant-design-vue";
import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import CollectionQuickAdd from "./CollectionQuickAdd.vue";

const mocks = vi.hoisted(() => ({
  fetch: vi.fn(),
  add: vi.fn(),
  conflict: new Error("conflict"),
}));

vi.mock("@/composable", () => ({
  useFetch: mocks.fetch,
  FETCH_METHOD: { get: "GET" },
}));

vi.mock("@/stores", () => ({
  useUserMoviesStore: () => ({ addUserMovie: mocks.add }),
}));

vi.mock("@/services/api", () => ({
  getApiResponseMessage: () => undefined,
  isApiConflictError: (error: unknown) => error === mocks.conflict,
}));

vi.mock("ant-design-vue", async (original) => ({
  ...(await original<typeof import("ant-design-vue")>()),
  message: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}));

const suggestion = {
  id: "movie-1",
  title: "Новый",
  isSerial: false,
  contentKind: "GENERAL",
  publishDate: null,
  inCollection: false,
};

describe("Быстрый ввод коллекции", () => {
  let wrapper: ReturnType<typeof mount>;
  const render = () => {
    wrapper = mount(CollectionQuickAdd, {
      attachTo: document.body,
      props: { userId: "owner", enabled: true, watchTonightEnabled: true },
      global: {
        components: { AButton: Button },
        stubs: {
          BaseIcon: true,
          teleport: true,
        },
      },
    });

    return wrapper;
  };

  beforeEach(() => {
    vi.useFakeTimers();
    mocks.fetch
      .mockReset()
      .mockResolvedValue({ status: 200, data: [suggestion] });

    mocks.add.mockReset().mockResolvedValue(undefined);
  });

  afterEach(() => {
    wrapper?.unmount();
    document.body.innerHTML = "";
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  it("закрывает панель по Escape, клику вне и при открытии подбора", async () => {
    render();
    await wrapper.get('[aria-label="Быстрый ввод"]').trigger("click");
    expect(
      wrapper.find('[aria-label="Название фильма или сериала"]').exists()
    ).toBe(true);

    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    await nextTick();
    expect(
      wrapper.find('[aria-label="Название фильма или сериала"]').exists()
    ).toBe(false);

    await wrapper.get('[aria-label="Быстрый ввод"]').trigger("click");
    await wrapper.get(".modal-backdrop").trigger("click");
    await nextTick();
    expect(
      wrapper.find('[aria-label="Название фильма или сериала"]').exists()
    ).toBe(false);

    await wrapper.get('[aria-label="Быстрый ввод"]').trigger("click");
    await wrapper
      .get('[aria-label="Что посмотреть сегодня?"]')
      .trigger("click");

    expect(
      wrapper.find('[aria-label="Название фильма или сериала"]').exists()
    ).toBe(false);

    expect(wrapper.emitted("watchTonight")).toHaveLength(1);
  });

  it("не возвращает старые подсказки после закрытия и повторного открытия", async () => {
    let finish!: (value: unknown) => void;

    mocks.fetch.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      })
    );

    render();
    await wrapper.get('[aria-label="Быстрый ввод"]').trigger("click");
    await wrapper.get("input").setValue("Новый");
    await vi.advanceTimersByTimeAsync(280);
    expect(mocks.fetch).toHaveBeenCalledTimes(1);
    await wrapper.get('[aria-label="Быстрый ввод"]').trigger("click");
    await wrapper.get('[aria-label="Быстрый ввод"]').trigger("click");
    finish({ status: 200, data: [suggestion] });
    await flushPromises();
    expect(wrapper.find(".quick-option").exists()).toBe(false);
  });

  it("отменяет отложенный поиск при отключении и размонтировании", async () => {
    render();
    await wrapper.get('[aria-label="Быстрый ввод"]').trigger("click");
    await wrapper.get("input").setValue("Новый");
    await wrapper.setProps({ enabled: false });
    await vi.advanceTimersByTimeAsync(300);
    expect(mocks.fetch).not.toHaveBeenCalled();
    expect(wrapper.find('[aria-label="Быстрый ввод"]').exists()).toBe(false);
    await wrapper.setProps({ enabled: true });
    await wrapper.get('[aria-label="Быстрый ввод"]').trigger("click");
    await wrapper.get("input").setValue("Другой");
    wrapper.unmount();
    await vi.advanceTimersByTimeAsync(300);
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it("сохраняет панель при конфликте, после успешного добавления закрывает её", async () => {
    mocks.add
      .mockRejectedValueOnce(mocks.conflict)
      .mockResolvedValueOnce(undefined);

    render();
    await wrapper.get('[aria-label="Быстрый ввод"]').trigger("click");
    await wrapper.get("input").setValue("Новый");
    await vi.advanceTimersByTimeAsync(280);
    await wrapper.get(".quick-option").trigger("click");
    await flushPromises();
    expect(wrapper.find("input").exists()).toBe(true);
    expect(wrapper.get(".quick-option").attributes("disabled")).toBeDefined();
    expect(wrapper.get(".quick-option").text()).toContain("Уже в коллекции");
    await wrapper.get(".quick-option").trigger("click");
    expect(mocks.add).toHaveBeenCalledOnce();
    mocks.fetch.mockResolvedValueOnce({
      status: 200,
      data: [{ ...suggestion, id: "second", title: "Другой" }],
    });

    await wrapper.get("input").setValue("Другой");
    await vi.advanceTimersByTimeAsync(280);
    await wrapper.get(".quick-option").trigger("click");
    await flushPromises();
    expect(mocks.add).toHaveBeenNthCalledWith(1, "owner", "movie-1", {});
    expect(mocks.add).toHaveBeenLastCalledWith("owner", "second", {});
    expect(wrapper.find("input").exists()).toBe(false);
  });

  it("различает ошибку, повтор и отсутствие совпадений", async () => {
    mocks.fetch
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce({ status: 200, data: [] });

    render();
    await wrapper.get(".quick-add-fab__button").trigger("click");

    const input = wrapper.get("input");

    await input.setValue("Д");
    await vi.advanceTimersByTimeAsync(300);
    expect(mocks.fetch).not.toHaveBeenCalled();
    await input.setValue("Дю");
    await vi.advanceTimersByTimeAsync(279);
    expect(mocks.fetch).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(wrapper.get('[role="alert"]').text()).toContain("Не удалось");
    expect(wrapper.text()).not.toContain("Ничего не найдено");
    await wrapper.get('[role="alert"] button').trigger("click");
    await flushPromises();
    expect(mocks.fetch).toHaveBeenCalledTimes(2);
    expect(wrapper.text()).toContain("Ничего не найдено");
  });

  it("пропускает уже добавленные при выборе с клавиатуры и блокирует повторную запись", async () => {
    mocks.fetch.mockResolvedValueOnce({
      status: 200,
      data: [{ ...suggestion, id: "known", inCollection: true }, suggestion],
    });

    let finish!: () => void;

    mocks.add.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        finish = resolve;
      })
    );

    render();
    await wrapper.get(".quick-add-fab__button").trigger("click");

    const input = wrapper.get("input");

    await input.setValue("Новый");
    await vi.advanceTimersByTimeAsync(280);
    await input.trigger("keydown", { key: "ArrowDown" });

    const option = wrapper.findAll(".quick-option")[1];

    expect(document.activeElement).toBe(option.element);
    await Promise.all([option.trigger("click"), option.trigger("click")]);
    expect(mocks.add).toHaveBeenCalledOnce();
    expect(mocks.add).toHaveBeenCalledWith("owner", "movie-1", {});
    finish();
    await flushPromises();
    expect(wrapper.find("input").exists()).toBe(false);
  });

  it("повторяет запись выбранного фильма после сбоя без повторного поиска", async () => {
    mocks.add.mockRejectedValueOnce(new Error("offline"));
    render();
    await wrapper.get(".quick-add-fab__button").trigger("click");
    await wrapper.get("input").setValue("Новый");
    await vi.advanceTimersByTimeAsync(280);
    await wrapper.get(".quick-option").trigger("click");
    await flushPromises();
    expect(wrapper.get<HTMLInputElement>("input").element.value).toBe("Новый");
    await wrapper.get(".notice button").trigger("click");
    await flushPromises();
    expect(mocks.fetch).toHaveBeenCalledOnce();
    expect(mocks.add).toHaveBeenCalledTimes(2);
    expect(mocks.add).toHaveBeenLastCalledWith("owner", "movie-1", {});
    expect(wrapper.find("input").exists()).toBe(false);
  });

  it("отменяет предыдущий HTTP-поиск и очищает ввод при смене пользователя", async () => {
    render();
    await wrapper.get(".quick-add-fab__button").trigger("click");
    await wrapper.get("input").setValue("Дюна");
    await vi.advanceTimersByTimeAsync(280);

    const signal = mocks.fetch.mock.calls[0][1].signal;

    await wrapper.get("input").setValue("Дюна 2");
    expect(signal.aborted).toBe(true);
    await wrapper.setProps({ userId: "other" });
    await vi.advanceTimersByTimeAsync(300);
    expect(wrapper.find("input").exists()).toBe(false);
    expect(mocks.fetch).toHaveBeenCalledOnce();
  });
});
