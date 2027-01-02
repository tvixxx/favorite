import { flushPromises, mount } from "@vue/test-utils";
import { createMemoryHistory, createRouter } from "vue-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import FeedbackPage from "./FeedbackPage.vue";

const mocks = vi.hoisted(() => ({ fetch: vi.fn() }));

vi.mock("@/composable", () => ({
  useFetch: mocks.fetch,
  FETCH_METHOD: { post: "POST" },
}));

vi.mock("@/state/state", () => ({
  useMainStore: () => ({
    userData: { id: "owner", email: "qa@example.test" },
    sessionRevision: 1,
  }),
}));

vi.mock("@/composable/useNavigateBack", () => ({
  useNavigateBack: () => ({ navigateBack: vi.fn() }),
}));

async function render(realPicker = false) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: "/feedback", component: FeedbackPage }],
  });

  await router.push("/feedback");

  const wrapper = mount(FeedbackPage, {
    attachTo: document.body,
    global: {
      plugins: [router],
      stubs: {
        BaseIcon: true,
        ImagePicker: realPicker
          ? false
          : {
              name: "ImagePicker",
              props: ["modelValue", "disabled"],
              emits: ["update:modelValue", "busy"],
              template: '<div data-testid="screenshot-picker" />',
            },
      },
    },
  });

  await flushPromises();

  return wrapper;
}

beforeEach(() => {
  mocks.fetch.mockReset();
});

describe("Отправка обратной связи", () => {
  it("показывает предупреждения до отправки и открывает импорт без потери черновика", async () => {
    const wrapper = await render();

    expect(wrapper.text()).not.toContain("Импорт коллекции — в работе");
    expect(wrapper.text()).toContain("Скриншот виден вам и администратору");
    expect(wrapper.text()).toContain("данные браузера и размер окна");
    await wrapper.get('input[value="BUG"]').setValue(true);
    await wrapper.get("textarea").setValue("Описание ошибки с файлом");
    await wrapper.get('input[type="email"]').setValue("answer@example.test");

    const picker = wrapper.getComponent({ name: "ImagePicker" });

    picker.vm.$emit("update:modelValue", { assetId: "demo", url: "/mock" });
    await wrapper.get(".feedback-help button").trigger("click");
    await flushPromises();

    expect(wrapper.get("#preference-collectionFilesEnabled").isVisible()).toBe(
      true
    );

    expect(wrapper.get("textarea").isVisible()).toBe(false);
    await wrapper.get(".additional-settings__back").trigger("click");
    await flushPromises();

    expect(wrapper.get<HTMLTextAreaElement>("textarea").element.value).toBe(
      "Описание ошибки с файлом"
    );

    expect(
      wrapper.get<HTMLInputElement>('input[value="BUG"]').element.checked
    ).toBe(true);

    expect(
      wrapper.get<HTMLInputElement>('input[type="email"]').element.value
    ).toBe("answer@example.test");

    expect(
      wrapper.getComponent({ name: "ImagePicker" }).props("modelValue")
    ).toMatchObject({ assetId: "demo" });

    expect(mocks.fetch).not.toHaveBeenCalled();
    wrapper.unmount();
  });

  it("проверяет почту и длину, допускает пустой адрес и блокирует повторную отправку", async () => {
    let finish!: (value: unknown) => void;

    mocks.fetch.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      })
    );

    const wrapper = await render();
    const text = wrapper.get("textarea");
    const email = wrapper.get('input[type="email"]');
    const send = wrapper.get('button[type="submit"]');

    await text.setValue(" 123456789 ");
    expect(send.attributes("disabled")).toBeDefined();
    await text.setValue("1234567890");
    await email.setValue("abc");
    expect(send.attributes("disabled")).toBeDefined();
    expect(email.attributes("aria-invalid")).toBe("true");
    await email.setValue("");
    await text.setValue("x".repeat(1001));
    expect(send.attributes("disabled")).toBeDefined();
    await text.setValue("x".repeat(1000));
    await wrapper.get('input[value="OTHER"]').setValue(true);
    expect(send.attributes("disabled")).toBeUndefined();

    await wrapper.get("form").trigger("submit");
    await wrapper.get("form").trigger("submit");
    expect(mocks.fetch).toHaveBeenCalledTimes(1);
    expect(mocks.fetch.mock.calls[0][1].data).toMatchObject({
      type: "OTHER",
      email: undefined,
      pageUrl: "/feedback",
      viewport: `${window.innerWidth}x${window.innerHeight}`,
      userAgent: navigator.userAgent,
    });

    expect(text.attributes("disabled")).toBeDefined();

    finish({ status: 201, data: { id: "ok" } });
    await flushPromises();
    expect(
      wrapper.get<HTMLInputElement>('input[value="IDEA"]').element.checked
    ).toBe(true);

    expect(wrapper.get('[role="status"]').text()).toContain("Спасибо");
    wrapper.unmount();
  });

  it("не отправляет короткий текст и очищает сообщение только после успешной отправки", async () => {
    mocks.fetch.mockResolvedValue({ status: 201, data: { id: "feedback-id" } });

    const wrapper = await render();
    const send = wrapper
      .findAll("button")
      .find((button) => button.text() === "Отправить")!;

    await wrapper.get("textarea").setValue("   коротко   ");
    expect(send.attributes("disabled")).toBeDefined();
    expect(mocks.fetch).not.toHaveBeenCalled();
    await wrapper.get("textarea").setValue("  Сообщение об ошибке  ");
    await send.trigger("click");
    await flushPromises();
    expect(mocks.fetch).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        data: expect.objectContaining({
          message: "Сообщение об ошибке",
          email: "qa@example.test",
        }),
      })
    );

    expect(wrapper.get<HTMLTextAreaElement>("textarea").element.value).toBe("");
    wrapper.unmount();
  });

  it("убирает ошибку неподдерживаемого файла после отправки текста без скриншота", async () => {
    mocks.fetch.mockResolvedValue({ status: 201, data: { id: "sent" } });

    const wrapper = await render(true);
    const input = wrapper.get('input[type="file"]');

    Object.defineProperty(input.element, "files", {
      configurable: true,
      value: [new File(["demo"], "заметка.txt", { type: "text/plain" })],
    });

    await input.trigger("change");
    expect(wrapper.get('[role="alert"]').text()).toContain("Поддерживаются");
    await wrapper.get("textarea").setValue("Отправлю сообщение без скриншота");
    await wrapper.get('button[type="submit"]').trigger("click");
    await flushPromises();
    expect(mocks.fetch.mock.calls[0][1].data.screenshotAssetId).toBeUndefined();
    expect(wrapper.get('[role="status"]').text()).toContain("Спасибо");
    expect(wrapper.find('[role="alert"]').exists()).toBe(false);
    wrapper.unmount();
  });

  it("сохраняет текст при ограничении запросов и позволяет повторить отправку", async () => {
    mocks.fetch
      .mockRejectedValueOnce({ response: { status: 429 } })
      .mockResolvedValueOnce({ status: 201, data: { id: "feedback-id" } });

    const wrapper = await render();

    await wrapper.get("textarea").setValue("Подробное описание проблемы");
    await wrapper
      .findAll("button")
      .find((button) => button.text() === "Отправить")!
      .trigger("click");

    await flushPromises();
    expect(wrapper.get<HTMLTextAreaElement>("textarea").element.value).toBe(
      "Подробное описание проблемы"
    );

    expect(wrapper.get('[role="alert"]').text()).toContain(
      "Слишком много обращений"
    );

    const retry = wrapper.get('button[type="submit"]');

    expect(retry.text()).toBe("Повторить");
    await retry.trigger("click");
    await flushPromises();
    expect(wrapper.get<HTMLTextAreaElement>("textarea").element.value).toBe("");
    expect(wrapper.find('[role="alert"]').exists()).toBe(false);
    wrapper.unmount();
  });

  it("ждёт загрузку скриншота, отправляет только ID и сохраняет вложение при ошибке до успешного повтора", async () => {
    mocks.fetch
      .mockRejectedValueOnce({ response: { status: 503 } })
      .mockResolvedValueOnce({ status: 201, data: { id: "feedback-id" } });

    const wrapper = await render();

    await wrapper.get("textarea").setValue("Описание со скриншотом");

    const picker = wrapper.getComponent({ name: "ImagePicker" });

    picker.vm.$emit("busy", true);
    await flushPromises();

    const send = wrapper
      .findAll("button")
      .find((button) => button.text() === "Отправить")!;

    expect(send.attributes("disabled")).toBeDefined();
    picker.vm.$emit("update:modelValue", {
      assetId: "11111111-1111-4111-8111-111111111111",
      url: "/uploads/images/fixture/full.webp",
    });

    picker.vm.$emit("busy", false);
    await flushPromises();
    await send.trigger("click");
    await flushPromises();
    expect(mocks.fetch.mock.calls[0][1].data.screenshotAssetId).toBe(
      "11111111-1111-4111-8111-111111111111"
    );

    expect(mocks.fetch.mock.calls[0][1].data).not.toHaveProperty("url");
    expect(picker.props("modelValue")).toMatchObject({
      assetId: "11111111-1111-4111-8111-111111111111",
    });

    const retry = wrapper.get('button[type="submit"]');

    expect(retry.text()).toBe("Повторить");
    await retry.trigger("click");
    await flushPromises();
    expect(
      wrapper.getComponent({ name: "ImagePicker" }).props("modelValue")
    ).toBeNull();

    wrapper.unmount();
  });
});
