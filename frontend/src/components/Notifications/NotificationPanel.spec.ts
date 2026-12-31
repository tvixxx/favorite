import { flushPromises, mount } from "@vue/test-utils";
import { reactive } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NotificationDto } from "@/stores/notifications/types";
import NavigationLinks from "@/components/NavigationLinks/NavigationLinks.vue";

const push = vi.fn();
const store = reactive({
  items: [] as NotificationDto[],
  unreadCount: 9,
  isError: null as string | null,
  hydrate: vi.fn(),
  markRead: vi.fn(),
  markAllRead: vi.fn(),
});

vi.mock("@/stores/notifications/notificationsStore", () => ({
  useNotificationsStore: () => store,
}));

vi.mock("@/stores/chat/chatStore", () => ({
  useChatStore: () => ({ totalUnreadCount: 0 }),
}));

vi.mock("@/state/state", () => ({
  useMainStore: () => ({ isLoggedIn: true, userData: { id: "owner" } }),
}));

vi.mock("vue-router", () => ({
  useRoute: () => ({ path: "/profile" }),
  useRouter: () => ({ push }),
}));

vi.mock("@/composable/useFeedbackAvailability", () => ({
  useFeedbackAvailability: () => ({ enabled: false }),
}));

const notices = (
  [
    {
      id: "m",
      type: "CHAT_MESSAGE",
      payload: {
        senderName: "Мария",
        senderId: "a/b",
        preview: "Что посмотрим?",
      },
    },
    { id: "f", type: "FRIEND_REQUEST", payload: { requesterName: "Борис" } },
    { id: "s", type: "SYSTEM", payload: { title: "Обновили чат" } },
  ] satisfies Pick<NotificationDto, "id" | "type" | "payload">[]
).map((item) => ({
  ...item,
  userId: "owner",
  createdAt: "2026-12-29T11:00:00Z",
  readAt: null,
}));

const render = () =>
  mount(NavigationLinks, {
    global: {
      stubs: {
        AButton: true,
        BaseIcon: true,
        AAvatar: true,
        ADrawer: true,
        ADropdown: { template: "<div><slot /></div>" },
        teleport: true,
      },
    },
  });
let wrapper: ReturnType<typeof render>;
const panel = () => wrapper.get('[role="dialog"][aria-label="Уведомления"]');
const bell = () => wrapper.get('[data-tour="nav-notifications"]');
const action = (label: string) => panel().get(`button[aria-label="${label}"]`);
const choose = async (label: string) => {
  const button = panel()
    .findAll("button")
    .find((b) => b.text().trim() === label);

  expect(button).toBeDefined();
  await button!.trigger("click");
};

beforeEach(async () => {
  vi.clearAllMocks();
  store.items = [...notices];
  store.isError = null;
  wrapper = render();
  await bell().trigger("click");
  await flushPromises();
});

afterEach(() => {
  wrapper.unmount();
  vi.useRealTimers();
});

describe("Уведомления по колокольчику", () => {
  it("группирует превью и сохраняет общий счётчик, не теряя остальные группы", async () => {
    expect(panel().text()).toContain("9");
    expect(panel().text()).toContain("Обновили чат");
    await choose("Чат");
    expect(panel().text()).toContain("Что посмотрим?");
    expect(panel().text()).not.toContain("Борис");
    await choose("Друзья");
    expect(panel().text()).toContain("Борис");
    expect(panel().text()).not.toContain("Мария");
    await choose("Система");
    expect(panel().text()).toContain("Обновили чат");
    await choose("Все");
    await choose("Прочитать все");
    expect(store.markAllRead).toHaveBeenCalledWith("owner");
  });

  it("отмечает галочкой без перехода, по строке открывает её источник", async () => {
    await action("Отметить прочитанным — Мария").trigger("click");
    expect(store.markRead).toHaveBeenCalledWith("owner", "m");
    expect(push).not.toHaveBeenCalled();
    await panel().get(".notification-list__item").trigger("click");
    await flushPromises();
    expect(push).toHaveBeenCalledWith("/chat/a%2Fb");
    expect(bell().attributes("aria-expanded")).toBe("false");
  });

  it("сохраняет список при повторной загрузке и не открывает чат после закрытия панели", async () => {
    await action("Закрыть").trigger("click");
    store.hydrate.mockImplementationOnce(() => new Promise(() => {}));
    await bell().trigger("click");
    expect(panel().text()).toContain("Что посмотрим?");

    let finish!: () => void;

    store.markRead.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        })
    );

    await panel().get(".notification-list__item").trigger("click");
    await action("Закрыть").trigger("click");
    finish();
    await flushPromises();
    expect(push).not.toHaveBeenCalled();
  });

  it("удерживает каркас первой загрузки и не возвращает его при обновлении", async () => {
    wrapper.unmount();
    vi.useFakeTimers();
    store.items = [];
    wrapper = render();
    store.hydrate.mockImplementationOnce(async () => {
      store.items = [...notices];
    });

    await bell().trigger("click");
    await vi.advanceTimersByTimeAsync(299);
    expect(panel().get("[aria-busy]").attributes("aria-busy")).toBe("true");
    expect(panel().text()).not.toContain("Мария");
    await vi.advanceTimersByTimeAsync(1);
    expect(panel().text()).toContain("Мария");
    await action("Закрыть").trigger("click");
    await bell().trigger("click");
    expect(panel().get("[aria-busy]").attributes("aria-busy")).toBe("false");
  });

  it("оставляет историю доступной при ошибке и повторяет запрос", async () => {
    store.items = [];
    store.isError = "Нет сети";
    await flushPromises();
    await choose("Повторить");
    expect(store.hydrate).toHaveBeenCalledTimes(2);
    await choose("Вся история уведомлений");
    expect(push).toHaveBeenCalledWith("/notifications");
  });
});
