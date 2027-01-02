import { mount, flushPromises } from "@vue/test-utils";
import { nextTick, reactive } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ImageSelection } from "@/services/media";
import ImagePicker from "./ImagePicker.vue";

const mocks = vi.hoisted(() => ({
  upload: vi.fn(),
  discard: vi.fn(),
  state: { sessionRevision: 0 },
}));

vi.mock("@/services/media", () => ({
  uploadImage: mocks.upload,
  discardImage: mocks.discard,
}));

vi.mock("@/state/state", () => ({ useMainStore: () => mocks.state }));

describe("Выбор изображения", () => {
  beforeEach(() => {
    mocks.upload.mockReset();
    mocks.discard.mockReset().mockResolvedValue(undefined);
    mocks.state = reactive({ sessionRevision: 0 });

    const NativeURL = URL;

    vi.stubGlobal(
      "URL",
      class extends NativeURL {
        static createObjectURL(file: File) {
          return `blob:fixture/${file.name}`;
        }
        static revokeObjectURL = vi.fn();
      }
    );
  });

  afterEach(() => vi.unstubAllGlobals());

  const render = () =>
    mount(ImagePicker, {
      props: { modelValue: null, purpose: "MOVIE_POSTER" },
      global: { stubs: { BaseIcon: true } },
    });
  const select = async (wrapper: ReturnType<typeof render>, name: string) => {
    const input = wrapper.get('input[type="file"]');

    Object.defineProperty(input.element, "files", {
      configurable: true,
      value: [new File(["fixture"], name, { type: "image/png" })],
    });

    await input.trigger("change");
  };

  it("сохраняет ошибку первой загрузки скриншота после сброса локального адреса", async () => {
    const wrapper = render();
    let fail!: (error: Error) => void;

    mocks.upload.mockReturnValueOnce(
      new Promise((_, reject) => {
        fail = reject;
      })
    );

    await wrapper.setProps({ purpose: "FEEDBACK_SCREENSHOT" });
    await select(wrapper, "снимок.png");

    const current = () =>
      wrapper
        .emitted<[ImageSelection | null]>("update:modelValue")
        ?.at(-1)?.[0];

    expect(current()?.url).toMatch(/^blob:/);
    await wrapper.setProps({ modelValue: current() });
    fail(new Error("network"));
    await flushPromises();
    expect(current()).toBeNull();
    await wrapper.setProps({ modelValue: current() });
    expect(wrapper.get('[role="alert"]').text()).toContain(
      "Не удалось загрузить скриншот"
    );

    expect(wrapper.find('[aria-label="Открыть скриншот"]').exists()).toBe(
      false
    );

    wrapper.unmount();
  });

  it("показывает защищённый скриншот и сохраняет имя при неудачной замене", async () => {
    const wrapper = render();

    await wrapper.setProps({ purpose: "FEEDBACK_SCREENSHOT" });
    mocks.upload.mockResolvedValueOnce({
      id: "screenshot",
      url: "/uploads/images/screenshot/full.webp",
      byteSize: 2048,
    });

    await select(wrapper, "снимок.png");
    await flushPromises();

    const selection = wrapper
      .emitted<[ImageSelection]>("update:modelValue")
      ?.at(-1)?.[0];

    expect(selection?.assetId).toBe("screenshot");

    await wrapper.setProps({ modelValue: selection });
    expect(wrapper.find('input[type="url"]').exists()).toBe(false);
    expect(wrapper.get('[aria-label="Открыть скриншот"]').text()).toContain(
      "снимок.png"
    );

    expect(wrapper.html()).not.toContain('src="/uploads/images/');
    mocks.upload.mockRejectedValueOnce(new Error("network"));
    await select(wrapper, "замена.png");
    await flushPromises();

    expect(wrapper.get('[aria-label="Открыть скриншот"]').text()).toContain(
      "снимок.png"
    );

    expect(wrapper.get('[aria-label="Открыть скриншот"]').text()).toContain(
      "2 КБ"
    );

    expect(wrapper.text()).not.toContain("замена.png");
    expect(mocks.discard).not.toHaveBeenCalled();
    await wrapper.get('[aria-label="Убрать изображение"]').trigger("click");
    expect(mocks.discard).toHaveBeenCalledWith("screenshot");
    wrapper.unmount();
  });

  it("показывает обработанную картинку и передаёт идентификатор медиа", async () => {
    mocks.upload.mockResolvedValue({
      id: "asset-id",
      url: "https://media.example.test/full.webp",
      thumbnailUrl: "https://media.example.test/small.webp",
      width: 800,
      height: 1200,
      byteSize: 1024,
    });

    const wrapper = render();

    await select(wrapper, "poster.png");
    await flushPromises();
    expect(wrapper.emitted("update:modelValue")?.at(-1)?.[0]).toMatchObject({
      assetId: "asset-id",
      url: "https://media.example.test/full.webp",
    });

    expect(wrapper.text()).toContain("800 × 1200");
    wrapper.unmount();
  });

  it("применяет введённую ссылку при выходе из поля перед сохранением формы", async () => {
    const wrapper = render();

    await wrapper
      .findAll("button")
      .find((button) => button.text() === "По ссылке")!
      .trigger("click");

    await wrapper
      .get('input[type="url"]')
      .setValue("https://images.example.test/poster.jpg");

    expect(wrapper.emitted("update:modelValue")?.at(-1)?.[0]).toEqual({
      url: "https://images.example.test/poster.jpg",
    });

    expect(mocks.upload).not.toHaveBeenCalled();
    wrapper.unmount();
  });

  it("не возвращает старый постер после выбора нового файла", async () => {
    let finish!: (value: unknown) => void;

    mocks.upload.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      })
    );

    mocks.upload.mockResolvedValueOnce({
      id: "new",
      url: "https://media.example.test/new.webp",
    });

    const wrapper = render();

    await select(wrapper, "old.png");
    await select(wrapper, "new.png");
    await flushPromises();
    finish({ id: "old", url: "https://media.example.test/old.webp" });
    await flushPromises();
    expect(wrapper.emitted("update:modelValue")?.at(-1)?.[0]).toMatchObject({
      assetId: "new",
    });

    wrapper.unmount();
  });

  it("отклоняет слишком большой файл до запроса", async () => {
    const wrapper = render();
    const input = wrapper.get('input[type="file"]');
    const file = new File(["fixture"], "large.png", { type: "image/png" });

    Object.defineProperty(file, "size", { value: 11 * 1024 * 1024 });
    Object.defineProperty(input.element, "files", {
      configurable: true,
      value: [file],
    });

    await input.trigger("change");
    expect(mocks.upload).not.toHaveBeenCalled();
    expect(wrapper.text()).toContain("10 МБ");
    wrapper.unmount();
  });

  it("сохраняет предыдущую загрузку, если замена не удалась", async () => {
    mocks.upload.mockResolvedValueOnce({
      id: "previous",
      url: "https://media.example.test/previous.webp",
    });

    mocks.upload.mockRejectedValueOnce(new Error("network"));

    const wrapper = render();

    await select(wrapper, "previous.png");
    await flushPromises();
    await select(wrapper, "replacement.png");
    await flushPromises();
    expect(mocks.discard).not.toHaveBeenCalled();
    expect(wrapper.emitted("update:modelValue")?.at(-1)?.[0]).toMatchObject({
      assetId: "previous",
    });

    wrapper.unmount();
  });

  it("удаляет предыдущую временную загрузку только после успешной замены", async () => {
    mocks.upload.mockResolvedValueOnce({
      id: "previous",
      url: "https://media.example.test/previous.webp",
    });

    mocks.upload.mockResolvedValueOnce({
      id: "next",
      url: "https://media.example.test/next.webp",
    });

    const wrapper = render();

    await select(wrapper, "previous.png");
    await flushPromises();
    await select(wrapper, "next.png");
    await flushPromises();
    expect(mocks.discard).toHaveBeenCalledWith("previous");
    expect(wrapper.emitted("update:modelValue")?.at(-1)?.[0]).toMatchObject({
      assetId: "next",
    });

    wrapper.unmount();
  });

  it("отменяет загрузку и освобождает blob при закрытии формы", async () => {
    mocks.upload.mockReturnValue(new Promise(() => {}));

    const wrapper = render();

    await select(wrapper, "poster.png");

    const options = mocks.upload.mock.calls[0][2];

    wrapper.unmount();
    expect(options.signal.aborted).toBe(true);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:fixture/poster.png");
  });

  it("различает передачу и обработку файла, отмена игнорирует поздний прогресс", async () => {
    mocks.upload.mockReturnValue(new Promise(() => {}));

    const wrapper = render();

    await select(wrapper, "poster.png");

    const options = mocks.upload.mock.calls[0][2];

    options.onProgress(50, 100);
    await nextTick();
    expect(wrapper.text()).toContain("Загружаем… 50%");
    options.onProgress(100, 100);
    await nextTick();
    expect(wrapper.text()).toContain("Готовим изображение…");
    expect(wrapper.emitted("busy")?.at(-1)).toEqual([true]);
    await wrapper
      .findAll("button")
      .find((button) => button.text() === "Отмена")!
      .trigger("click");

    options.onProgress(100, 100);
    await nextTick();
    expect(options.signal.aborted).toBe(true);
    expect(wrapper.find("progress").exists()).toBe(false);
    expect(wrapper.emitted("busy")?.at(-1)).toEqual([false]);
    wrapper.unmount();
  });
});
