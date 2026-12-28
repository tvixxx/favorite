import { defineStore } from "pinia";
import { ref, shallowRef, computed, watch, onScopeDispose } from "vue";
import { io, Socket } from "socket.io-client";
import { useFetch, FETCH_METHOD, useAuthToken } from "@/composable";
import { isSuccessStatus } from "@/utils";
import { useUserStatusStore } from "../userStatus/userStatusStore";
import { useNotificationsStore } from "../notifications/notificationsStore";
import type { NotificationDto } from "../notifications/types";
import { createRequestGuard } from "@/utils/requestGuard";
import { useFriendsStore } from "../friends/friendsStore";

export interface Message {
  id: string;
  senderId: string;
  receiverId: string;
  content: string;
  isRead: boolean;
  createdAt: string;
  sender?: {
    id: string;
    username: string;
    email?: string;
  };
  receiver?: {
    id: string;
    username: string;
    email?: string;
  };
}

export interface Conversation {
  otherUser: {
    id: string;
    email?: string;
    fullName?: string;
    username?: string;
  };
  lastMessage: Message;
  unreadCount: number;
}

export const useChatStore = defineStore("chat", () => {
  const socket = shallowRef<Socket | null>(null);
  const conversations = ref<Conversation[]>([]);
  const messages = ref<Map<string, Message[]>>(new Map());
  const currentChatUserId = ref<string | null>(null);
  const currentUserId = ref<string | null>(null);
  const connectionState = shallowRef<
    "disconnected" | "connecting" | "connected" | "reconnecting"
  >("disconnected");
  const isConnected = computed(() => connectionState.value === "connected");
  const isLoading = ref(false);
  const hasLoadedConversations = ref(false);
  const isError = ref<string | null>(null);
  const isMessagesError = ref(false);
  const isMessagesLoading = ref(false);
  let sessionRevision = 0;
  let syncing = false;
  let startFallback: ReturnType<typeof setTimeout> | undefined;
  let conversationFlight:
    | { userId: string; promise: Promise<void> }
    | undefined;
  let syncGeneration = 0;
  let notificationTimer: ReturnType<typeof setInterval> | undefined;
  let notificationSyncing = false;
  let notificationSyncAgain = false;
  const conversationRequests = createRequestGuard();
  const messageRequests = createRequestGuard();

  const userStatusStore = useUserStatusStore();
  const accessToken = useAuthToken();

  watch(accessToken, (next, previous) => {
    if (!next) {
      disconnect();

      return;
    }

    if (next && next !== previous && socket.value) {
      connectionState.value = "reconnecting";
      socket.value.disconnect().connect();
    }
  });

  const markAsRead = (otherUserId: string) => {
    const me = currentUserId.value;

    if (!me || document.visibilityState === "hidden") {
      return;
    }

    const conversation = conversations.value.find(
      (c) => c.otherUser.id === otherUserId
    );

    if (conversation) {
      conversation.unreadCount = 0;
    }

    const thread = messages.value.get(otherUserId);

    if (thread) {
      thread.forEach((msg) => {
        if (msg.senderId === otherUserId && msg.receiverId === me) {
          msg.isRead = true;
        }
      });
    }

    if (socket.value?.connected) {
      socket.value.emit("message:read", { otherUserId });
    }
  };

  // Локально обновить беседу входящим сообщением (без полного refetch на каждое).
  // Возвращает false, если собеседник новый — тогда вызывающий подтянет список.
  const patchConversationFromMessage = (
    message: Message,
    me: string
  ): boolean => {
    const peerId =
      message.senderId === me ? message.receiverId : message.senderId;

    const existing = conversations.value.find((c) => c.otherUser.id === peerId);

    if (!existing) {
      return false;
    }

    existing.lastMessage = message;

    // входящее и не в открытом чате → +1 непрочитанное
    const inbound = message.senderId === peerId;

    if (
      inbound &&
      (currentChatUserId.value !== peerId ||
        document.visibilityState === "hidden")
    ) {
      existing.unreadCount += 1;
    }

    // поднять беседу наверх (последняя активность)
    const idx = conversations.value.indexOf(existing);

    if (idx > 0) {
      conversations.value.splice(idx, 1);
      conversations.value.unshift(existing);
    }

    return true;
  };

  const connect = (userId: string) => {
    if (!accessToken.value || !userId.trim()) return;
    if (currentUserId.value && currentUserId.value !== userId) disconnect();
    // Любой существующий сокет (в т.ч. переподключающийся) не пересоздаём —
    // иначе старый осиротеет с автопереподключением и слушателями
    if (socket.value) {
      return;
    }

    currentUserId.value = userId;
    connectionState.value = "connecting";

    // За одним доменом сокет ходит на тот же origin (VITE_SOCKET_URL=""),
    // путь /socket.io проксирует nginx. В деве — прямой адрес бэкенда.
    const backendUrl =
      import.meta.env.VITE_SOCKET_URL ??
      import.meta.env.VITE_API_URL ??
      "http://localhost:3005";

    socket.value = io(`${backendUrl}/chat`, {
      auth: (callback) => callback({ token: accessToken.value }),
    });

    // Счётчики нужны и без работающего сокета. При успешном подключении их загружает resume.
    let firstConnection = true;
    const fallback = (): void => {
      if (!firstConnection || currentUserId.value !== userId) return;
      firstConnection = false;
      clearTimeout(startFallback);
      void Promise.allSettled([
        fetchConversations(userId),
        useNotificationsStore().hydrate(userId),
      ]);
    };

    startFallback = setTimeout(fallback, 500);
    socket.value.on("connect_error", fallback);
    socket.value.on("connect", () => {
      clearTimeout(startFallback);
      connectionState.value = "connected";

      const initial = firstConnection;

      firstConnection = false;
      void resume(initial);
    });

    document.addEventListener("visibilitychange", onResume);
    window.addEventListener("pageshow", onResume);
    window.addEventListener("online", onResume);
    notificationTimer = setInterval(() => {
      if (document.visibilityState !== "hidden" && socket.value?.connected)
        void refreshNotificationState();
    }, 30000);

    socket.value.on("presence:snapshot", (ids: string[]) => {
      userStatusStore.clearStatuses();
      for (const id of ids) userStatusStore.setUserOnline(id, "");
    });

    socket.value.on("disconnect", (reason) => {
      connectionState.value = "reconnecting";
      syncing = false;
      syncGeneration++;
      userStatusStore.clearStatuses();
      if (reason === "io server disconnect" && currentUserId.value) {
        const connection = socket.value;
        const requestRevision = sessionRevision;

        void useFetch("/auth/@me")
          .then(() => {
            if (
              requestRevision === sessionRevision &&
              socket.value === connection
            )
              connection?.connect();
          })
          .catch(() => {
            if (requestRevision === sessionRevision)
              isError.value = "Сессия чата истекла. Войдите снова.";
          });
      }
    });

    socket.value.on("message:received", async (message: Message) => {
      const me = userId;
      const peerId =
        message.senderId === me ? message.receiverId : message.senderId;

      if (!peerId || peerId === me) {
        return;
      }

      if (!messages.value.has(peerId)) {
        messages.value.set(peerId, []);
      }

      const thread = messages.value.get(peerId)!;

      if (thread.some((item) => item.id === message.id)) return;
      thread.push(message);

      // Патчим беседу локально; полный refetch — только для нового собеседника
      const patched = patchConversationFromMessage(message, me);

      if (!patched) {
        await fetchConversations(userId, true);
      }

      const openPeer = currentChatUserId.value;

      if (openPeer === peerId) {
        markAsRead(openPeer);
      }
    });

    socket.value.on(
      "messages:read",
      ({
        userId: readByUserId,
        through,
        messageId,
      }: {
        userId: string;
        through?: string;
        messageId?: string;
      }) => {
        const userMessages = messages.value.get(readByUserId);

        if (userMessages) {
          userMessages.forEach((msg) => {
            if (
              msg.senderId === userId &&
              (messageId
                ? msg.id === messageId
                : !through || Date.parse(msg.createdAt) <= Date.parse(through))
            ) {
              msg.isRead = true;
            }
          });
        }
      }
    );

    socket.value.on(
      "user:online",
      ({ userId: onlineUserId }: { userId: string }) => {
        userStatusStore.setUserOnline(onlineUserId, "");
      }
    );

    socket.value.on(
      "user:offline",
      ({ userId: offlineUserId }: { userId: string }) => {
        userStatusStore.setUserOffline(offlineUserId);
      }
    );

    socket.value.on("friendship:changed", () => {
      void Promise.allSettled([
        refreshFriends(userId),
        useNotificationsStore().hydrate(userId),
      ]);

      if (socket.value?.connected) socket.value.emit("presence:sync");
    });

    socket.value.on("notification:new", (dto: NotificationDto) => {
      const silent =
        dto.type === "CHAT_MESSAGE" &&
        dto.payload.senderId === currentChatUserId.value &&
        document.visibilityState !== "hidden";

      useNotificationsStore().applyIncoming(dto, silent);
    });

    socket.value.on(
      "notifications:changed",
      () => void refreshNotificationState()
    );

    socket.value.on(
      "conversation:read",
      ({
        otherUserId,
        through,
        messageId,
      }: {
        otherUserId: string;
        through: string;
        messageId?: string;
      }) => {
        const cutoff = Date.parse(through);

        if (!Number.isFinite(cutoff)) return;
        messages.value.get(otherUserId)?.forEach((message) => {
          if (
            message.receiverId === userId &&
            (messageId
              ? message.id === messageId
              : Date.parse(message.createdAt) <= cutoff)
          )
            message.isRead = true;
        });

        void refreshNotificationState();
      }
    );
  };

  async function refreshNotificationState(): Promise<void> {
    notificationSyncAgain = true;
    if (notificationSyncing) return;

    const me = currentUserId.value;

    if (!me) return;

    const revision = sessionRevision;

    notificationSyncing = true;
    try {
      do {
        notificationSyncAgain = false;
        await Promise.allSettled([
          useNotificationsStore().hydrate(me),
          fetchConversations(me, true),
        ]);
      } while (notificationSyncAgain && revision === sessionRevision);
    } finally {
      if (revision === sessionRevision) notificationSyncing = false;
    }
  }

  async function refreshFriends(userId: string): Promise<void> {
    const friends = useFriendsStore();

    await Promise.all([
      friends.fetchRequests(userId),
      friends.fetchStats(userId),
      friends.fetchFriends(userId),
      friends.fetchSubscriptions(userId),
      friends.fetchSubscribers(userId),
    ]);
  }

  function onResume(): void {
    if (document.visibilityState === "hidden") {
      syncGeneration++;
      syncing = false;

      return;
    }

    void resume();
  }

  async function resume(initial = false): Promise<void> {
    const me = currentUserId.value;

    if (!me || !socket.value || document.visibilityState === "hidden") return;
    if (!socket.value.connected) {
      socket.value.connect();

      return;
    }

    if (syncing) return;
    clearTimeout(startFallback);
    syncing = true;

    const generation = ++syncGeneration;

    const revision = sessionRevision;
    const peer = currentChatUserId.value;

    socket.value.emit("presence:sync");
    try {
      await Promise.allSettled([
        initial && hasLoadedConversations.value
          ? Promise.resolve()
          : fetchConversations(me, !initial),
        peer ? fetchMessages(me, peer) : Promise.resolve(),
        useNotificationsStore().hydrate(me),
        initial ? Promise.resolve() : refreshFriends(me),
      ]);

      if (
        revision === sessionRevision &&
        generation === syncGeneration &&
        peer === currentChatUserId.value &&
        peer &&
        !isMessagesError.value
      )
        markAsRead(peer);
    } finally {
      if (revision === sessionRevision && generation === syncGeneration)
        syncing = false;
    }
  }

  const disconnect = () => {
    sessionRevision++;
    syncGeneration++;
    clearTimeout(startFallback);
    conversationFlight = undefined;
    clearInterval(notificationTimer);
    notificationTimer = undefined;
    notificationSyncing = false;
    notificationSyncAgain = false;
    syncing = false;
    document.removeEventListener("visibilitychange", onResume);
    window.removeEventListener("pageshow", onResume);
    window.removeEventListener("online", onResume);
    conversationRequests.invalidate();
    messageRequests.invalidate();
    if (socket.value) {
      socket.value.removeAllListeners();
      socket.value.disconnect();
      socket.value = null;
      currentUserId.value = null;
    }

    // Чистим чат-состояние, чтобы не текло между сессиями (logout)
    conversations.value = [];
    hasLoadedConversations.value = false;
    messages.value = new Map();
    currentChatUserId.value = null;
    currentUserId.value = null;
    isLoading.value = false;
    isMessagesLoading.value = false;
    isMessagesError.value = false;
    isError.value = null;
    connectionState.value = "disconnected";
    userStatusStore.clearStatuses();
  };

  function fetchConversations(userId: string, force = false): Promise<void> {
    if (!force && conversationFlight?.userId === userId)
      return conversationFlight.promise;

    const promise = requestConversations(userId).finally(() => {
      if (conversationFlight?.promise === promise)
        conversationFlight = undefined;
    });

    conversationFlight = { userId, promise };

    return promise;
  }

  const requestConversations = async (userId: string) => {
    const requestRevision = sessionRevision;
    const isCurrent = conversationRequests.begin();

    isLoading.value = true;
    isError.value = null;

    try {
      const response = await useFetch<Conversation[]>(
        `/users/${userId}/messages/conversations`,
        { method: FETCH_METHOD.get }
      );

      if (requestRevision !== sessionRevision || !isCurrent()) return;

      if (isSuccessStatus(response.status)) {
        conversations.value = response.data;
        hasLoadedConversations.value = true;
      } else {
        isError.value = "Не удалось загрузить диалоги";
      }
    } catch {
      if (requestRevision !== sessionRevision || !isCurrent()) return;
      isError.value = "Не удалось загрузить диалоги";
    } finally {
      if (requestRevision === sessionRevision && isCurrent())
        isLoading.value = false;
    }
  };

  const fetchMessages = async (
    userId: string,
    otherUserId: string,
    limit = 50
  ) => {
    const requestRevision = sessionRevision;
    const isCurrent = messageRequests.begin();

    isMessagesError.value = false;
    isMessagesLoading.value = true;

    try {
      const response = await useFetch<Message[]>(
        `/users/${userId}/messages/${otherUserId}?limit=${limit}`,
        { method: FETCH_METHOD.get }
      );

      if (requestRevision !== sessionRevision || !isCurrent()) return;

      if (isSuccessStatus(response.status)) {
        const combined = new Map<string, Message>();

        for (const message of response.data) combined.set(message.id, message);
        for (const message of messages.value.get(otherUserId) ?? []) {
          const saved = combined.get(message.id);

          combined.set(message.id, {
            ...message,
            ...saved,
            isRead: message.isRead || saved?.isRead || false,
          });
        }

        const history = [...combined.values()].sort(
          (a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt)
        );

        messages.value.set(otherUserId, history);

        return history;
      }

      isMessagesError.value = true;
    } catch {
      if (requestRevision !== sessionRevision || !isCurrent()) return;
      isMessagesError.value = true;
    } finally {
      if (requestRevision === sessionRevision && isCurrent())
        isMessagesLoading.value = false;
    }
  };

  const sendMessage = async (
    receiverId: string,
    content: string
  ): Promise<Message> => {
    if (!socket.value?.connected) {
      throw new Error("WebSocket not connected");
    }

    if (!currentUserId.value) {
      throw new Error("User not authenticated");
    }

    const connection = socket.value;
    const me = currentUserId.value;
    const saved = await new Promise<Message>((resolve, reject) => {
      connection
        .timeout(10000)
        .emit(
          "message:send",
          { receiverId, content },
          (error: Error | null, result: Message | undefined) => {
            if (error || !result?.id)
              reject(
                new Error(
                  "Не удалось подтвердить отправку. Проверьте соединение и историю чата."
                )
              );
            else resolve(result);
          }
        );
    });

    if (socket.value !== connection || currentUserId.value !== me)
      throw new Error("Сессия чата завершена");

    if (!messages.value.has(receiverId)) {
      messages.value.set(receiverId, []);
    }

    const thread = messages.value.get(receiverId)!;

    if (!thread.some((item) => item.id === saved.id)) thread.push(saved);
    if (!patchConversationFromMessage(saved, me))
      void fetchConversations(me, true);

    return saved;
  };

  const openChat = async (userId: string, otherUserId: string) => {
    const requestRevision = sessionRevision;

    currentChatUserId.value = otherUserId;
    await fetchMessages(userId, otherUserId);
    if (
      requestRevision === sessionRevision &&
      currentChatUserId.value === otherUserId &&
      !isMessagesError.value
    )
      markAsRead(otherUserId);
  };

  const closeChat = () => {
    messageRequests.invalidate();
    isMessagesLoading.value = false;
    currentChatUserId.value = null;
  };

  const totalUnreadCount = computed(() => {
    return conversations.value.reduce((sum, conv) => sum + conv.unreadCount, 0);
  });

  const currentMessages = computed(() => {
    if (!currentChatUserId.value) {
      return [];
    }

    return messages.value.get(currentChatUserId.value) || [];
  });

  onScopeDispose(disconnect);

  return {
    socket,
    conversations,
    messages,
    currentChatUserId,
    currentUserId,
    isConnected,
    isLoading,
    hasLoadedConversations,
    isError,
    isMessagesError,
    isMessagesLoading,
    totalUnreadCount,
    currentMessages,
    connect,
    disconnect,
    fetchConversations,
    fetchMessages,
    sendMessage,
    markAsRead,
    openChat,
    closeChat,
  };
});
