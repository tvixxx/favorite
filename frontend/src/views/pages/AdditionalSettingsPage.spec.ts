import { flushPromises, mount } from "@vue/test-utils";
import { reactive } from "vue";
import { createMemoryHistory, createRouter } from "vue-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { UserPreferences } from "@/utils/userPreferences";
import AdditionalSettingsPage from "./AdditionalSettingsPage.vue";

const mocks = vi.hoisted(() => ({
  main: null as unknown as ReturnType<typeof makeMain>,
}));

vi.mock("@/state/state", () => ({ useMainStore: () => mocks.main }));

function makeMain() {
  return reactive({
    userData: { id: "owner", quickAddEnabled: true } as {
      id: string;
    } & Partial<UserPreferences>,
    sessionRevision: 1,
    isUpdatingProfile: false,
    updateProfile: vi.fn(async (patch: Partial<UserPreferences>) => {
      Object.assign(mocks.main.userData, patch);
    }),
  });
}

const cancel = vi.fn();
const animate = vi.fn(() => ({ cancel }));
const originalAnimate = Object.getOwnPropertyDescriptor(
  Element.prototype,
  "animate"
);
let wrapper: ReturnType<typeof mount>;

beforeEach(() => {
  mocks.main = makeMain();
  cancel.mockClear();
  animate.mockClear();
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  Object.defineProperty(Element.prototype, "animate", {
    configurable: true,
    value: animate,
  });
});

afterEach(() => {
  wrapper?.unmount();
  if (originalAnimate)
    Object.defineProperty(Element.prototype, "animate", originalAnimate);
  else Reflect.deleteProperty(Element.prototype, "animate");
  vi.unstubAllGlobals();
});

async function open(path = "/profile/settings") {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      {
        path: "/profile/settings",
        name: "profile-settings",
        component: AdditionalSettingsPage,
      },
      { path: "/profile", component: { template: "<div/>" } },
    ],
  });

  await router.push(path);
  wrapper = mount(AdditionalSettingsPage, {
    attachTo: document.body,
    global: { plugins: [router], stubs: { BaseIcon: true } },
  });

  await flushPromises();

  return router;
}

describe("Дополнительные настройки", () => {
  it("показывает текущие виды и раскрывает только выбранную настройку", async () => {
    await open();

    const summaries = wrapper.findAll(".layout-summary");

    expect(summaries.map((button) => button.text())).toEqual([
      expect.stringContaining("Обложки"),
      expect.stringContaining("Мультивыбор"),
      expect.stringContaining("По имени"),
    ]);

    expect(
      wrapper.findAll(".layout-grid").filter((group) => group.isVisible())
    ).toHaveLength(0);

    await summaries[1].trigger("click");
    expect(summaries[1].attributes("aria-expanded")).toBe("true");
    expect(wrapper.get("#hint-INLINE").isVisible()).toBe(true);
    expect(wrapper.get("#options-listAddMode").text()).toContain("В карточке");
    await wrapper.get('[aria-label="Вид аналитики"]').trigger("click");
    expect(wrapper.get(".visibility-settings__mode").isVisible()).toBe(true);
    expect(wrapper.get(".visibility-settings__mode").text()).toContain(
      "Основная"
    );

    expect(summaries[1].attributes("aria-expanded")).toBe("false");
    expect(wrapper.get("#hint-INLINE").isVisible()).toBe(false);
    expect(mocks.main.updateProfile).not.toHaveBeenCalled();
  });

  it("открывает импорт первым в коллекции без включения настройки", async () => {
    const router = await open();

    await wrapper.get('[aria-label="Импорт и экспорт"]').trigger("click");
    await flushPromises();

    expect(router.currentRoute.value.query.section).toBe("personal");
    expect(
      wrapper.findAll("[data-tour^='setting-']")[0].attributes("data-tour")
    ).toBe("setting-collectionFilesEnabled");

    expect(
      wrapper
        .get("#preference-collectionFilesEnabled")
        .attributes("aria-checked")
    ).toBe("false");

    expect(mocks.main.updateProfile).not.toHaveBeenCalled();
  });

  it("блокирует переключение раздела и сброс на время сохранения", async () => {
    const router = await open();

    mocks.main.isUpdatingProfile = true;
    await flushPromises();
    expect(
      wrapper.get('[aria-label="Импорт и экспорт"]').attributes("disabled")
    ).toBeDefined();

    expect(wrapper.get('[role="status"]').text()).toContain("Сохраняем");
    await wrapper.get("nav button:nth-of-type(3)").trigger("click");
    expect(router.currentRoute.value.query.section).toBeUndefined();
    expect(
      wrapper.get(".restore-layouts").attributes("disabled")
    ).toBeDefined();
  });

  it("позволяет отменить ошибку с клавиатуры и продолжить с исходного переключателя", async () => {
    await open("/profile/settings?section=personal");
    mocks.main.updateProfile.mockRejectedValueOnce(new Error("offline"));

    const toggle = wrapper.get<HTMLButtonElement>(
      "#preference-collectionFilesEnabled"
    );

    toggle.element.focus();
    await toggle.trigger("click");
    await flushPromises();

    const alert = wrapper.get('[role="alert"]');
    const cancelButton = alert.get<HTMLButtonElement>("button:last-child");

    expect(document.activeElement).toBe(alert.get("button").element);
    cancelButton.element.focus();
    await cancelButton.trigger("click");
    await flushPromises();
    expect(document.activeElement).toBe(toggle.element);
    expect(toggle.attributes("aria-checked")).toBe("false");
    expect(mocks.main.updateProfile).toHaveBeenCalledTimes(1);
  });

  it("предлагает только согласованные варианты и сохраняет три независимых выбора", async () => {
    await open();

    const picked = () =>
      wrapper
        .findAll(".layout-option input")
        .filter((x) => (x.element as HTMLInputElement).checked)
        .map((x) => x.attributes("value"));

    expect(wrapper.findAll(".layout-option")).toHaveLength(7);
    expect(picked()).toEqual(["COVERS", "MULTIPLE", "DIRECTORY"]);
    for (const [key, value] of [
      ["listsLayout", "COLUMNS"],
      ["listAddMode", "QUICK"],
      ["listAddMode", "INLINE"],
      ["actorsLayout", "FILMS"],
    ]) {
      const summary = wrapper.get(`[aria-controls="options-${key}"]`);

      if (summary.attributes("aria-expanded") !== "true") {
        await summary.trigger("click");
      }

      await wrapper.get('input[value="' + value + '"]').setValue(true);
      await flushPromises();
      expect(mocks.main.updateProfile).toHaveBeenLastCalledWith({
        [key]: value,
      });
    }

    await wrapper.get('[aria-label="Раздел «Актёры»"]').trigger("click");
    await flushPromises();
    expect(picked()).toEqual(["COLUMNS", "INLINE", "FILMS"]);
    await wrapper.get(".restore-layouts").trigger("click");
    await flushPromises();
    expect(picked()).toEqual(["COVERS", "MULTIPLE", "DIRECTORY"]);
    expect(mocks.main.userData.showActorsSection).toBe(false);
  });

  it("при отказе сервера показывает сохранённый вид и повторяет только неудачную смену", async () => {
    await open();
    mocks.main.updateProfile.mockRejectedValueOnce(new Error("network"));
    await wrapper.get('[aria-controls="options-listAddMode"]').trigger("click");
    await wrapper.get('input[value="INLINE"]').setValue(true);
    await flushPromises();
    expect(
      (wrapper.get('input[value="MULTIPLE"]').element as HTMLInputElement)
        .checked
    ).toBe(true);

    expect(
      (wrapper.get('input[value="INLINE"]').element as HTMLInputElement).checked
    ).toBe(false);

    await wrapper.get('[role="alert"] button').trigger("click");
    await flushPromises();
    expect(mocks.main.updateProfile).toHaveBeenLastCalledWith({
      listAddMode: "INLINE",
    });

    expect(
      (wrapper.get('input[value="INLINE"]').element as HTMLInputElement).checked
    ).toBe(true);
  });

  it("открывает только выбранную категорию и сохраняет изменённый выбор между категориями", async () => {
    const router = await open();

    expect(wrapper.find('[aria-label="Показывать достижения"]').exists()).toBe(
      true
    );

    await wrapper.get("nav button:nth-of-type(2)").trigger("click");
    await flushPromises();
    expect(router.currentRoute.value.query.section).toBe("personal");
    expect(wrapper.find('[aria-label="Показывать достижения"]').exists()).toBe(
      false
    );

    await wrapper.get('[aria-label="Быстрый ввод"]').trigger("click");
    await flushPromises();
    await wrapper.get("nav button:nth-of-type(3)").trigger("click");
    await flushPromises();
    expect(wrapper.find('[aria-label="Быстрый ввод"]').exists()).toBe(false);
    expect(wrapper.find('[aria-label="Новые сообщения"]').exists()).toBe(true);
    await wrapper.get("nav button:nth-of-type(2)").trigger("click");
    await flushPromises();
    expect(
      wrapper.get('[aria-label="Быстрый ввод"]').attributes("aria-checked")
    ).toBe("false");

    expect(wrapper.get("a").attributes("href")).toBe("/profile");
  });

  it("открывает уведомления по прямой ссылке и возвращает вид приложения для неизвестной категории", async () => {
    const router = await open("/profile/settings?section=notifications");

    expect(wrapper.find('[aria-label="Новые сообщения"]').exists()).toBe(true);
    await router.replace("/profile/settings?section=unknown");
    await flushPromises();
    expect(wrapper.find('[aria-label="Показывать достижения"]').exists()).toBe(
      true
    );

    expect(wrapper.find('[aria-label="Новые сообщения"]').exists()).toBe(false);
  });

  it("показывает новую категорию с тем же появлением, что история уведомлений, и отменяет прежнее движение", async () => {
    await open();
    expect(animate).not.toHaveBeenCalled();
    await wrapper.get("nav button:nth-of-type(2)").trigger("click");
    await flushPromises();
    expect(animate).toHaveBeenCalledWith([{ opacity: 0 }, { opacity: 1 }], {
      duration: 180,
      easing: "ease-out",
    });

    await wrapper.get("nav button:nth-of-type(2)").trigger("click");
    await flushPromises();
    expect(animate).toHaveBeenCalledTimes(1);
    await wrapper.get("nav button:nth-of-type(3)").trigger("click");
    await flushPromises();
    expect(cancel).toHaveBeenCalledTimes(1);
    wrapper.unmount();
    expect(cancel).toHaveBeenCalledTimes(2);
  });

  it("меняет категорию без движения при включённом уменьшении анимации", async () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    await open();
    await wrapper.get("nav button:nth-of-type(2)").trigger("click");
    await flushPromises();
    expect(wrapper.find('[aria-label="Быстрый ввод"]').exists()).toBe(true);
    expect(animate).not.toHaveBeenCalled();
  });
});
