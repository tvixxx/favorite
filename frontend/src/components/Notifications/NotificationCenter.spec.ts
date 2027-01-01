import { flushPromises, mount, enableAutoUnmount } from "@vue/test-utils";
import { reactive } from "vue";
import { createMemoryHistory, createRouter } from "vue-router";
import { afterEach, onTestFinished, describe, expect, it, vi } from "vitest";
import NotificationCenter from "./NotificationCenter.vue";

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn() }));

vi.mock("@/services/api", () => ({ default: api }));
vi.mock("@/state/state", () => ({
  useMainStore: () => ({
    userData: { id: "owner", timezone: "Europe/Samara" },
  }),
}));

const store = reactive({ changeVersion: 0, hydrate: vi.fn() });

vi.mock("@/stores/notifications/notificationsStore", () => ({
  useNotificationsStore: () => store,
}));

const through = "2026-12-31T14:00:00Z";
const sender = {
  id: "alice",
  name: "Алиса",
  username: "alice",
  total: 2,
  unread: 2,
  preview: "Привет",
  lastAt: through,
};
const event = {
  id: "message",
  type: "CHAT_MESSAGE",
  title: "Алиса",
  body: "Привет",
  readAt: null,
  createdAt: through,
  actions: [{ label: "Открыть чат", path: "/chat" }],
};

enableAutoUnmount(afterEach);
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.resetAllMocks();
  localStorage.removeItem("fv-notification-view:owner");
});

async function createCenter(mobile = false) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({
      matches: mobile && query.includes("max-width"),
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }))
  );

  const scroll = Element.prototype.scrollIntoView;

  Element.prototype.scrollIntoView = vi.fn();
  onTestFinished(() => {
    Element.prototype.scrollIntoView = scroll;
  });

  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: "/notifications", component: NotificationCenter },
      { path: "/chat", component: { template: "<div />" } },
    ],
  });

  await router.push("/notifications");
  api.get.mockImplementation(async (url: string) => ({
    data: url.endsWith("/summary")
      ? { people: 5, system: 3, asOf: through }
      : url.endsWith("/senders")
      ? { items: [sender], total: 1 }
      : { items: [event], total: 1, unread: 2 },
  }));

  const wrapper = mount(NotificationCenter, {
    attachTo: document.body,
    global: {
      plugins: [router],
      stubs: { BaseIcon: true, AButton: true, teleport: true },
    },
  });
  const click = async (name: string) => {
    const button = wrapper
      .findAll("button")
      .find((b) => (b.attributes("aria-label") ?? b.text().trim()) === name);

    expect(button, name).toBeDefined();
    await button!.trigger("click");
    await flushPromises();
  };

  await flushPromises();

  return { wrapper, click, router };
}

describe("История уведомлений", () => {
  it("при сбое сводки показывает ошибку вместо пустой истории и повторяет загрузку", async () => {
    api.get.mockRejectedValueOnce(new Error("Нет связи"));

    const { wrapper, click } = await createCenter(true);

    expect(wrapper.text()).toContain("Не удалось обновить уведомления");
    expect(wrapper.text()).not.toContain("Событий от пользователей пока нет");
    await click("Повторить");
    expect(wrapper.text()).toContain("Алиса");
    expect(wrapper.text()).not.toContain("Не удалось обновить уведомления");
  });

  it("позволяет вернуться ко всем событиям из пустого списка непрочитанных", async () => {
    const { click, wrapper } = await createCenter();

    api.get.mockResolvedValueOnce({ data: { items: [], total: 0, unread: 0 } });
    await click("Непрочитанные");
    expect(wrapper.text()).toContain("Нет непрочитанных");
    await click("Сбросить фильтры");
    expect(wrapper.get("article").text()).toContain("Привет");
    expect(wrapper.get(".only").attributes("aria-pressed")).toBe("false");
  });

  it("возвращает фокус к выбранному человеку по Escape", async () => {
    const { wrapper } = await createCenter(true);
    const row = wrapper.get("[data-sender]");

    await row.trigger("click");
    await flushPromises();
    expect(document.activeElement).toBe(
      wrapper.get("button[aria-label='К отправителям']").element
    );

    await wrapper
      .get("button[aria-label='К отправителям']")
      .trigger("keydown", { key: "Escape" });

    await flushPromises();
    expect(document.activeElement).toBe(row.element);
  });

  it("не читает раздел до подтверждения и при отмене", async () => {
    const { click, wrapper } = await createCenter();

    await click("Прочитать от всех");
    expect(wrapper.get('[role="dialog"]').text()).toContain("Все отправители");
    expect(api.post).not.toHaveBeenCalled();
    await click("Отмена");
    expect(api.post).not.toHaveBeenCalled();
    await click("Прочитать от всех");
    await click("Прочитать 5");
    expect(api.post).toHaveBeenCalledExactlyOnceWith(
      "/users/owner/notification-center/read",
      { scope: "people", through }
    );
  });

  it("подтверждение для человека сохраняет отправителя и границу прочтения при обновлении", async () => {
    const { click, wrapper } = await createCenter();

    await click("Прочитать все события этого отправителя");
    expect(wrapper.get('[role="dialog"]').text()).toContain("Алиса");
    api.get.mockResolvedValueOnce({
      data: { people: 6, system: 3, asOf: "2027-01-01T10:00:00Z" },
    });

    store.changeVersion++;
    await flushPromises();
    expect(wrapper.get('[aria-label="Люди"]').text()).toContain("6");
    await click("Прочитать 2");
    expect(api.post).toHaveBeenCalledExactlyOnceWith(
      "/users/owner/notification-center/read",
      { scope: "person", actorId: "alice", through }
    );
  });

  it("отмечает только системные события и запоминает вид отдельно для каждого раздела", async () => {
    const { click, wrapper } = await createCenter();

    await click("Карточки");
    await click("Система");
    await click("Компактно");
    await click("Прочитать системные");
    await click("Прочитать 3");
    expect(api.post).toHaveBeenCalledExactlyOnceWith(
      "/users/owner/notification-center/read",
      { scope: "system", through }
    );

    await click("Люди");
    expect(
      wrapper.get('[aria-label="Карточки"]').attributes("aria-pressed")
    ).toBe("true");

    expect(
      JSON.parse(localStorage.getItem("fv-notification-view:owner")!)
    ).toEqual({ people: "grid", system: "compact" });
  });

  it("по галочке повторяет неудачную запись без перехода и массового чтения", async () => {
    const { click, router, wrapper } = await createCenter();

    api.patch.mockRejectedValueOnce(new Error("Нет связи"));
    await click("Отметить событие прочитанным");
    expect(wrapper.text()).toContain("Не удалось сохранить прочтение");
    await click("Повторить");
    expect(api.patch.mock.calls).toEqual([
      ["/users/owner/notifications/message/read"],
      ["/users/owner/notifications/message/read"],
    ]);

    expect(api.post).not.toHaveBeenCalled();
    expect(router.currentRoute.value.path).toBe("/notifications");
  });

  it("после чтения обновляет сводку один раз и принимает следующее внешнее событие", async () => {
    const { click } = await createCenter();

    store.hydrate.mockImplementationOnce(async () => {
      store.changeVersion++;
    });

    api.get.mockClear();
    await click("Отметить событие прочитанным");

    const summaries = () =>
      api.get.mock.calls.filter(([url]) => url.endsWith("/summary"));

    expect(summaries()).toHaveLength(1);
    store.changeVersion++;
    await flushPromises();
    expect(summaries()).toHaveLength(2);
  });

  it("при неудачном прочтении открывает чат только после успешного повтора", async () => {
    const { click, router } = await createCenter();

    api.patch.mockRejectedValueOnce(new Error("Нет связи"));
    await click("Открыть чат");
    expect(router.currentRoute.value.path).toBe("/notifications");
    await click("Повторить");
    expect(router.currentRoute.value.path).toBe("/chat");
  });
});
