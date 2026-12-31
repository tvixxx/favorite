import {
  createPinia,
  disposePinia,
  getActivePinia,
  setActivePinia,
} from "pinia";
import { ref } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useChatStore, type Message } from "./chatStore";
import { useUserStatusStore } from "../userStatus/userStatusStore";
import { useFriendsStore } from "../friends/friendsStore";

const mocks = vi.hoisted(() => ({
  io: vi.fn(),
  useFetch: vi.fn(),
  hydrate: vi.fn(),
}));
const token = ref<string | null>("first-access");

vi.mock("socket.io-client", () => ({ io: mocks.io }));
vi.mock("@/composable", () => ({
  useFetch: mocks.useFetch,
  useAuthToken: () => token,
  FETCH_METHOD: { get: "GET" },
}));

vi.mock("../notifications/notificationsStore", () => ({
  useNotificationsStore: () => ({
    applyIncoming: vi.fn(),
    hydrate: mocks.hydrate,
  }),
}));

function historyRows(count: number): Message[] {
  return Array.from({ length: count }, (_, index) => ({
    id: String(index),
    senderId: "peer",
    receiverId: "me",
    content: "Сообщение " + index,
    createdAt: new Date(2026, 11, 30, 12, index).toISOString(),
    isRead: true,
    interactionVersion: 0,
  }));
}

describe("Авторизация соединения чата", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    token.value = "first-access";
    mocks.io.mockReset();
    mocks.hydrate.mockReset().mockResolvedValue(undefined);
    mocks.useFetch.mockReset();
    mocks.io.mockReturnValue({
      on: vi.fn(),
      emit: vi.fn(),
      disconnect: vi.fn().mockReturnThis(),
      connect: vi.fn().mockReturnThis(),
      removeAllListeners: vi.fn(),
    });
  });

  afterEach(() => {
    disposePinia(getActivePinia()!);
    vi.restoreAllMocks();
  });

  it("объединяет совпавшие запросы диалогов на первом подключении, а при повторном синхронизируется заново", async () => {
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
    mocks.useFetch.mockResolvedValue({ status: 200, data: [] });

    const store = useChatStore();

    store.connect("user-id");

    const connected = mocks.io.mock.results[0].value.on.mock.calls.find(
      ([ev]: [string]) => ev === "connect"
    )[1];

    store.socket!.connected = true;

    const pending = store.fetchConversations("user-id");

    connected();
    await pending;
    await vi.waitFor(() => expect(mocks.hydrate).toHaveBeenCalledTimes(1));
    expect(mocks.useFetch).toHaveBeenCalledTimes(1);
    connected();
    await vi.waitFor(() => expect(mocks.hydrate).toHaveBeenCalledTimes(2));
    expect(
      mocks.useFetch.mock.calls.filter(([url]) =>
        url.endsWith("/conversations")
      )
    ).toHaveLength(2);
  });

  it("при недоступном сокете загружает счётчики один раз, после выхода не запускает отложенный запрос", async () => {
    vi.useFakeTimers();
    try {
      mocks.useFetch.mockResolvedValue({ status: 200, data: [] });

      const store = useChatStore();

      store.connect("user-id");

      const failed = mocks.io.mock.results[0].value.on.mock.calls.find(
        ([ev]: [string]) => ev === "connect_error"
      )[1];

      failed();
      failed();
      await vi.advanceTimersByTimeAsync(1200);
      expect(mocks.hydrate).toHaveBeenCalledTimes(1);
      expect(mocks.useFetch).toHaveBeenCalledTimes(1);
      store.disconnect();
      store.connect("other");
      store.disconnect();
      await vi.advanceTimersByTimeAsync(1200);
      expect(mocks.hydrate).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("при возвращении во вкладку подтягивает пропущенные сообщения и обновляет присутствие", async () => {
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");

    const missed = {
      id: "missed",
      senderId: "peer-id",
      receiverId: "user-id",
      content: "Пока вас не было",
      isRead: false,
      createdAt: "2026-10-20T12:00:00Z",
    };

    mocks.useFetch.mockImplementation(async (url: string) => ({
      status: 200,
      data: url.includes("/messages/peer-id") ? [missed] : [],
    }));

    const store = useChatStore();

    store.connect("user-id");
    store.socket!.connected = true;
    store.currentChatUserId = "peer-id";
    document.dispatchEvent(new Event("visibilitychange"));
    await vi.waitFor(() =>
      expect(store.currentMessages.map((item) => item.id)).toEqual(["missed"])
    );

    expect(store.socket!.emit).toHaveBeenCalledWith("presence:sync");
  });

  it("возврат из фона не ждёт зависший запрос предыдущего подключения", async () => {
    let visibility: DocumentVisibilityState = "visible";

    vi.spyOn(document, "visibilityState", "get").mockImplementation(
      () => visibility
    );

    let finish!: (value: unknown) => void;
    let messagesRequested = 0;
    const fresh = {
      id: "fresh",
      senderId: "peer-id",
      receiverId: "user-id",
      content: "После возврата",
      isRead: false,
      createdAt: "2026-10-21T12:00:00Z",
    };

    mocks.useFetch.mockImplementation((url: string) => {
      if (url.includes("/messages/peer-id") && ++messagesRequested === 1)
        return new Promise((resolve) => {
          finish = resolve;
        });

      return Promise.resolve({
        status: 200,
        data: url.includes("/messages/peer-id") ? [fresh] : [],
      });
    });

    const store = useChatStore();

    store.connect("user-id");
    store.socket!.connected = true;
    store.currentChatUserId = "peer-id";
    document.dispatchEvent(new Event("visibilitychange"));
    await vi.waitFor(() => expect(messagesRequested).toBe(1));
    visibility = "hidden";
    document.dispatchEvent(new Event("visibilitychange"));
    visibility = "visible";
    document.dispatchEvent(new Event("visibilitychange"));
    await vi.waitFor(() =>
      expect(store.currentMessages.map((item) => item.id)).toEqual(["fresh"])
    );

    finish({ status: 200, data: [] });
  });

  it("не читает сообщение автоматически, когда открытый чат скрыт", async () => {
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");

    const store = useChatStore();

    store.connect("user-id");
    store.socket!.connected = true;
    store.currentChatUserId = "peer-id";

    const incoming = {
      id: "new",
      senderId: "peer-id",
      receiverId: "user-id",
      content: "Привет",
      isRead: false,
      createdAt: "2026-10-20T12:00:00Z",
    };

    store.conversations = [
      {
        otherUser: { id: "peer-id", email: "" },
        lastMessage: incoming,
        unreadCount: 0,
      },
    ];

    const handler = mocks.io.mock.results[0].value.on.mock.calls.find(
      ([event]: [string]) => event === "message:received"
    )[1];

    await handler(incoming);
    expect(store.totalUnreadCount).toBe(1);
    expect(store.currentMessages[0].isRead).toBe(false);
    expect(store.socket!.emit).not.toHaveBeenCalledWith(
      "message:read",
      expect.anything()
    );
  });

  it.each(["messages:read", "conversation:read"])(
    "точечное событие %s не читает остальные сообщения",
    (event) => {
      mocks.useFetch.mockResolvedValue({ status: 200, data: [] });

      const store = useChatStore();

      store.connect("user-id");

      const incoming = event === "conversation:read";
      const message = {
        senderId: incoming ? "peer-id" : "user-id",
        receiverId: incoming ? "user-id" : "peer-id",
        content: "Сообщение",
        isRead: false,
        createdAt: "2026-10-20T12:00:00Z",
      };

      store.messages.set("peer-id", [
        { ...message, id: "older" },
        { ...message, id: "chosen" },
      ]);

      const handler = mocks.io.mock.results[0].value.on.mock.calls.find(
        ([name]: [string]) => name === event
      )[1];

      handler({
        userId: "peer-id",
        otherUserId: "peer-id",
        messageId: "chosen",
        through: "2026-10-20T13:00:00Z",
      });

      expect(store.messages.get("peer-id")?.map((item) => item.isRead)).toEqual(
        [false, true]
      );
    }
  );

  it("обновляет входящие заявки без перехода на другую страницу", async () => {
    mocks.useFetch.mockImplementation(async (url: string) => ({
      status: 200,
      data: url.endsWith("/friends/requests")
        ? [{ id: "repeated-request" }]
        : [],
    }));

    const store = useChatStore();

    store.connect("user-id");
    store.socket!.connected = true;

    const handler = mocks.io.mock.results[0].value.on.mock.calls.find(
      ([event]: [string]) => event === "friendship:changed"
    )[1];

    handler();
    await vi.waitFor(() =>
      expect(useFriendsStore().requests.map((item) => item.id)).toEqual([
        "repeated-request",
      ])
    );

    expect(useFriendsStore().pendingRequestsCount).toBe(1);
  });

  it("снимок присутствия убирает устаревший статус после переподключения", () => {
    const store = useChatStore();
    const statuses = useUserStatusStore();

    statuses.setUserOnline("old-peer", "");
    store.connect("user-id");

    const handler = mocks.io.mock.results[0].value.on.mock.calls.find(
      ([event]: [string]) => event === "presence:snapshot"
    )?.[1];

    expect(handler).toBeTypeOf("function");
    handler(["new-peer"]);
    expect(statuses.isUserOnline("old-peer")).toBe(false);
    expect(statuses.isUserOnline("new-peer")).toBe(true);
  });

  it("передаёт актуальный access при каждом подключении, без заявленного userId", () => {
    useChatStore().connect("user-id");

    const options = mocks.io.mock.calls[0][1];
    const handshake = () => {
      let result: unknown;

      if (typeof options.auth === "function")
        options.auth((value: unknown) => {
          result = value;
        });
      else result = options.auth;

      return result;
    };

    expect(handshake()).toEqual({ token: "first-access" });
    token.value = "new-access";
    expect(handshake()).toEqual({ token: "new-access" });
    expect(options.query?.userId).toBeUndefined();
  });

  it("не теряет свежую реакцию при поздней истории и не создаёт непрочитанное", async () => {
    const store = useChatStore();

    store.connect("me");

    const row = {
      id: "id",
      senderId: "peer",
      receiverId: "me",
      content: "Фильм",
      isRead: true,
      createdAt: "2026-12-01",
      interactionVersion: 1,
    };

    store.messages.set("peer", [row]);

    const change = mocks.io.mock.results[0].value.on.mock.calls.find(
      ([key]: [string]) => key === "message:changed"
    )[1];

    change({
      ...row,
      interactionVersion: 3,
      peerReaction: "🔥",
      isRead: false,
    });

    change({ ...row, interactionVersion: 2, peerReaction: "😂" });
    mocks.useFetch.mockResolvedValue({ status: 200, data: [row] });
    await store.fetchMessages("me", "peer");
    expect(store.messages.get("peer")).toEqual([
      { ...row, interactionVersion: 3, peerReaction: "🔥" },
    ]);

    expect(store.totalUnreadCount).toBe(0);
  });

  it("обновляет реакции только на загружаемой странице и сохраняет границу истории", async () => {
    const store = useChatStore();
    const rows = historyRows(53);

    store.connect("me");

    const change = mocks.io.mock.results[0].value.on.mock.calls.find(
      ([key]: [string]) => key === "message:changed"
    )[1];

    mocks.useFetch.mockResolvedValueOnce({ status: 200, data: rows.slice(3) });

    const opening = store.openChat("me", "peer");

    change({ ...rows[0], interactionVersion: 1, peerReaction: "❤️" });
    change({ ...rows[3], interactionVersion: 2, peerReaction: "🔥" });
    change({ ...rows[3], interactionVersion: 1, peerReaction: "👏" });
    await opening;
    expect(store.currentMessages[0]).toMatchObject({
      id: "3",
      peerReaction: "🔥",
    });

    mocks.useFetch.mockResolvedValueOnce({
      status: 200,
      data: rows.slice(0, 3),
    });

    const older = store.loadOlder();

    change({ ...rows[1], interactionVersion: 1, peerReaction: "👍" });
    await older;
    expect(mocks.useFetch.mock.calls.at(-1)?.[0]).toContain("before=3");
    expect(store.currentMessages.map((row) => row.id)).toEqual(
      rows.map((row) => row.id)
    );

    expect(store.currentMessages[1].peerReaction).toBe("👍");
  });

  it("после долгого отключения загружает пропущенные сообщения до старой переписки", async () => {
    const store = useChatStore();
    const rows = historyRows(5);

    store.connect("me");
    store.currentChatUserId = "peer";
    store.messages.set("peer", [rows[0]]);
    mocks.useFetch.mockResolvedValueOnce({ status: 200, data: rows.slice(3) });
    await store.fetchMessages("me", "peer", 2);
    mocks.useFetch.mockImplementationOnce(async (url: string) => ({
      status: 200,
      data: url.endsWith("before=3") ? rows.slice(0, 3) : [],
    }));

    await store.loadOlder();
    expect(store.currentMessages.map((row) => row.id)).toEqual([
      "0",
      "1",
      "2",
      "3",
      "4",
    ]);
  });

  it("сохраняет уже загруженную историю при пересечении страниц с одинаковым временем", async () => {
    const store = useChatStore();
    const rows = historyRows(4).map((row) => ({
      ...row,
      createdAt: "2026-12-30T12:00:00Z",
    }));

    store.connect("me");
    store.currentChatUserId = "peer";
    store.messages.set("peer", rows.slice(0, 3));
    mocks.useFetch.mockResolvedValueOnce({ status: 200, data: rows.slice(2) });
    await store.fetchMessages("me", "peer", 2);
    expect(store.currentMessages.map((row) => row.id)).toEqual([
      "0",
      "1",
      "2",
      "3",
    ]);
  });

  it("убирает индикатор набора при смене чата и по таймауту", async () => {
    vi.useFakeTimers();
    try {
      const store = useChatStore();

      store.connect("me");
      store.currentChatUserId = "alice";

      const typing = mocks.io.mock.results[0].value.on.mock.calls.find(
        ([key]: [string]) => key === "message:typing"
      )[1];

      typing({ senderId: "bob", active: true });
      expect(store.isPeerTyping).toBe(false);
      typing({ senderId: "alice", active: true });
      expect(store.isPeerTyping).toBe(true);
      vi.advanceTimersByTime(6000);
      expect(store.isPeerTyping).toBe(false);
      typing({ senderId: "alice", active: true });
      store.closeChat();
      expect(store.isPeerTyping).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it("запоминает начало непрочитанных до отметки о прочтении только в открытом диалоге", async () => {
    const store = useChatStore();

    store.connect("me");

    const entry = {
      id: "new",
      senderId: "peer",
      receiverId: "me",
      createdAt: "2026-12-30T08:30:00Z",
      isRead: false,
      content: "Что смотрим?",
    };

    mocks.useFetch.mockResolvedValue({
      status: 200,
      data: [{ ...entry, id: "seen", isRead: true }, entry],
    });

    await store.openChat("me", "peer");
    expect(store.firstUnreadId).toBe("new");
    expect(store.currentMessages[1].isRead).toBe(true);
    store.closeChat();
    expect(store.firstUnreadId).toBeNull();
  });

  it.each([50, 51, 101])(
    "сохраняет настоящую границу при %i непрочитанных после подгрузки истории",
    async (count) => {
      const store = useChatStore();
      const rows = historyRows(count).map((row) => ({ ...row, isRead: false }));

      store.connect("me");
      mocks.useFetch.mockResolvedValueOnce({
        status: 200,
        data: [
          {
            otherUser: { id: "peer" },
            lastMessage: rows[count - 1],
            unreadCount: count,
            firstUnreadId: rows[0].id,
          },
        ],
      });

      await store.fetchConversations("me");
      mocks.useFetch.mockResolvedValueOnce({
        status: 200,
        data: rows.slice(-50),
      });

      await store.openChat("me", "peer");
      expect(store.totalUnreadCount).toBe(0);
      expect(store.firstUnreadId).toBe(rows[0].id);
      for (let end = count - 50; end > 0; end -= 50) {
        mocks.useFetch.mockResolvedValueOnce({
          status: 200,
          data: rows
            .slice(Math.max(0, end - 50), end)
            .map((row) => ({ ...row, isRead: true })),
        });

        await store.loadOlder();
      }

      expect(store.currentMessages[0].id).toBe(store.firstUnreadId);
      store.closeChat();
      mocks.useFetch.mockResolvedValueOnce({
        status: 200,
        data: rows.slice(-50).map((row) => ({ ...row, isRead: true })),
      });

      await store.openChat("me", "peer");
      expect(store.firstUnreadId).toBeNull();
    }
  );

  it("не создаёт соединение без access", () => {
    token.value = null;
    useChatStore().connect("user-id");
    expect(mocks.io).not.toHaveBeenCalled();
  });

  it("добавляет сообщение с серверным id только после подтверждения", async () => {
    const store = useChatStore();

    store.connect("user-id");
    store.socket!.connected = true;

    const delivered = {
      id: "saved-id",
      senderId: "user-id",
      receiverId: "peer-id",
      content: "Привет",
      isRead: false,
      createdAt: "2026-01-01",
    };
    const emit = vi.fn((_event, _payload, ack) => ack(null, delivered));

    store.socket!.timeout = vi.fn(() => ({ emit })) as never;

    const saved = await store.sendMessage("peer-id", "Привет");

    expect(saved).toEqual(delivered);
    expect(store.messages.get("peer-id")).toEqual([delivered]);
    expect(emit).toHaveBeenCalledWith(
      "message:send",
      { receiverId: "peer-id", content: "Привет" },
      expect.any(Function)
    );
  });

  it("при таймауте не оставляет ложное отправленное сообщение", async () => {
    const store = useChatStore();

    store.connect("user-id");
    store.socket!.connected = true;
    store.socket!.timeout = vi.fn(() => ({
      emit: vi.fn((_event, _payload, ack) => ack(new Error("timeout"))),
    })) as never;

    await expect(store.sendMessage("peer-id", "Привет")).rejects.toThrow();
    expect(store.messages.get("peer-id") ?? []).toEqual([]);
  });

  it.each(["conversations", "messages"])(
    "не возвращает %s старой сессии после выхода",
    async (kind) => {
      let finish!: (value: unknown) => void;

      mocks.useFetch.mockReturnValueOnce(
        new Promise((resolve) => {
          finish = resolve;
        })
      );

      const store = useChatStore();
      const pending =
        kind === "conversations"
          ? store.fetchConversations("user-id")
          : store.fetchMessages("user-id", "peer-id");

      store.disconnect();
      finish({ status: 200, data: [{ id: "old-session-data" }] });
      await pending;
      expect(store.conversations).toEqual([]);
      expect(store.messages.size).toBe(0);
    }
  );

  it("отличает загруженный пустой список от первой загрузки и сбрасывает состояние при выходе", async () => {
    const store = useChatStore();

    expect(store.hasLoadedConversations).toBe(false);
    mocks.useFetch.mockResolvedValue({ status: 200, data: [] });
    await store.fetchConversations("user-id");
    expect(store.hasLoadedConversations).toBe(true);
    expect(store.conversations).toEqual([]);
    store.disconnect();
    expect(store.hasLoadedConversations).toBe(false);
  });

  it("ошибка первой загрузки не помечает список загруженным", async () => {
    const store = useChatStore();

    mocks.useFetch.mockRejectedValue(new Error("offline"));
    await store.fetchConversations("user-id");
    expect(store.hasLoadedConversations).toBe(false);
    expect(store.isError).toBeTruthy();
  });

  it("не теряет сообщение сокета при поздней загрузке истории", async () => {
    let finish!: (value: unknown) => void;

    mocks.useFetch.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      })
    );

    const store = useChatStore();

    store.connect("user-id");

    const pending = store.fetchMessages("user-id", "peer-id");
    const incoming = {
      id: "incoming",
      senderId: "peer-id",
      receiverId: "user-id",
      content: "Новое",
      isRead: false,
      createdAt: "2026-10-04T12:00:00Z",
    };
    const handler = mocks.io.mock.results[0].value.on.mock.calls.find(
      ([event]: [string]) => event === "message:received"
    )[1];

    await handler(incoming);
    finish({
      status: 200,
      data: [{ ...incoming, id: "old", createdAt: "2026-10-03T12:00:00Z" }],
    });

    await pending;
    expect(store.messages.get("peer-id")?.map((item) => item.id)).toEqual([
      "old",
      "incoming",
    ]);
  });

  it("повтор доставки не увеличивает число непрочитанных", async () => {
    const store = useChatStore();

    store.connect("user-id");

    const incoming = {
      id: "incoming",
      senderId: "peer-id",
      receiverId: "user-id",
      content: "Новое",
      isRead: false,
      createdAt: "2026-10-04T12:00:00Z",
    };

    store.conversations = [
      {
        otherUser: { id: "peer-id", email: "fixture@example.com" },
        lastMessage: incoming,
        unreadCount: 0,
      },
    ];

    const handler = mocks.io.mock.results[0].value.on.mock.calls.find(
      ([event]: [string]) => event === "message:received"
    )[1];

    await handler(incoming);
    await handler(incoming);
    expect(store.totalUnreadCount).toBe(1);
    expect(store.messages.get("peer-id")).toHaveLength(1);
  });
});
