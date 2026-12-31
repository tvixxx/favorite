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

export interface ChatExtras {
  replyToId?: string;
  pollMovieIds?: string[];
}
export type ChatChange = { vote: string[] } | { reaction: string | null };

export interface Message {
  replyToId?: string | null;
  replyTo?: { id: string; senderId: string; content: string } | null;
  pollMovieIds?: string[];
  myVotes?: string[];
  peerVotes?: string[];
  peerVoted?: boolean;
  myReaction?: string | null;
  peerReaction?: string | null;
  interactionVersion?: number;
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
    avatarThumbnailUrl?: string | null;
    email?: string;
    fullName?: string;
    username?: string;
  };
  lastMessage: Message;
  unreadCount: number;
  firstUnreadId?: string | null;
}

function compareMessageOrder(a: Message, b: Message): number {
  return (
    Date.parse(a.createdAt) - Date.parse(b.createdAt) ||
    a.id.localeCompare(b.id)
  );
}

export const useChatStore = defineStore("chat", () => {
  const socket = shallowRef<Socket | null>(null);
  const conversations = ref<Conversation[]>([]);
  const messages = ref<Map<string, Message[]>>(new Map());
  const currentChatUserId = ref<string | null>(null);
  const rememberedChatUserId = shallowRef<string | null>(null);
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
  const pendingChanges = new Map<string, Message>();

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

  const isPeerTyping = shallowRef(false);
  let typingTimer: ReturnType<typeof setTimeout> | undefined;
  const clearTyping = (): void => {
    clearTimeout(typingTimer);
    isPeerTyping.value = false;
  };

  watch(currentChatUserId, clearTyping, { flush: "sync" });

  function setTyping(receiverId: string, active: boolean): void {
    if (socket.value?.connected)
      socket.value.emit("message:typing", { receiverId, active });
  }

  function mergeMessage(row: Message, other?: Message): Message {
    if (!other) return row;

    const newest =
      (row.interactionVersion ?? 0) >= (other.interactionVersion ?? 0)
        ? row
        : other;

    return { ...newest, isRead: row.isRead || other.isRead };
  }

  function historyRow(row: Message): Message {
    return mergeMessage(row, pendingChanges.get(row.id));
  }

  function applyChange(row: Message): void {
    const me = currentUserId.value;

    if (!me || ![row.senderId, row.receiverId].includes(me)) return;

    const peer = row.senderId === me ? row.receiverId : row.senderId;
    const thread = messages.value.get(peer);
    const previous = thread?.find((item) => item.id === row.id);

    if (previous) {
      if ((previous.interactionVersion ?? 0) >= (row.interactionVersion ?? 0))
        return;
      Object.assign(previous, row, { isRead: previous.isRead || row.isRead });
    } else if (
      currentChatUserId.value === peer &&
      (isMessagesLoading.value || olderLoading.value)
    ) {
      // Реакция может относиться к другой странице и не должна сдвигать границу истории.
      pendingChanges.set(row.id, historyRow(row));
    }
  }

  async function changeMessage(
    messageId: string,
    change: ChatChange
  ): Promise<void> {
    const connection = socket.value;
    const revision = sessionRevision;

    if (!connection?.connected) throw new Error("Нет соединения с чатом");

    const result: Message | undefined = await connection
      .timeout(10000)
      .emitWithAck("message:change", { messageId, ...change });

    if (revision !== sessionRevision || connection !== socket.value) return;
    if (result?.id !== messageId)
      throw new Error("Не удалось обновить сообщение");
    applyChange(result);
  }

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
      conversation.firstUnreadId = null;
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
      if (!existing.unreadCount) existing.firstUnreadId = message.id;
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
      clearTyping();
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

    socket.value.on("message:changed", applyChange);
    socket.value.on(
      "message:typing",
      ({ senderId, active }: { senderId: string; active: boolean }) => {
        if (
          senderId !== currentChatUserId.value ||
          currentUserId.value !== userId
        )
          return;
        clearTyping();
        if (active) {
          isPeerTyping.value = true;
          typingTimer = setTimeout(clearTyping, 4500);
        }
      }
    );

    socket.value.on("message:received", async (message: Message) => {
      const me = userId;
      const peerId =
        message.senderId === me ? message.receiverId : message.senderId;

      if (!peerId || peerId === me) {
        return;
      }

      if (message.senderId === currentChatUserId.value) clearTyping();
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
    clearTyping();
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
    rememberedChatUserId.value = null;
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
        const cached = messages.value.get(otherUserId) ?? [];
        const first = response.data[0];
        // После долгого отключения между последней страницей и кешем возможен пропуск.
        const gap =
          response.data.length >= limit &&
          !cached.some((row) => row.id === first.id);

        for (const row of response.data) combined.set(row.id, historyRow(row));
        for (const row of cached) {
          if (gap && compareMessageOrder(row, first) < 0) continue;

          const saved = combined.get(row.id);

          combined.set(row.id, saved ? mergeMessage(saved, row) : row);
        }

        const history = [...combined.values()].sort(compareMessageOrder);

        if (
          currentChatUserId.value === otherUserId &&
          history.length === response.data.length
        )
          hasOlder.value = response.data.length >= limit;
        else if (
          currentChatUserId.value === otherUserId &&
          history.length >= limit &&
          !olderLoading.value
        )
          hasOlder.value = true;
        messages.value.set(otherUserId, history);

        return history;
      }

      isMessagesError.value = true;
    } catch {
      if (requestRevision !== sessionRevision || !isCurrent()) return;
      isMessagesError.value = true;
    } finally {
      if (requestRevision === sessionRevision && isCurrent()) {
        isMessagesLoading.value = false;
        if (!olderLoading.value) pendingChanges.clear();
      }
    }
  };

  const sendMessage = async (
    receiverId: string,
    content: string,
    extras: ChatExtras = {}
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
          { receiverId, content, ...extras },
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

    if (receiverId === currentChatUserId.value) firstUnreadId.value = null;

    const thread = messages.value.get(receiverId)!;

    if (!thread.some((item) => item.id === saved.id)) thread.push(saved);
    if (!patchConversationFromMessage(saved, me))
      void fetchConversations(me, true);

    return saved;
  };

  const firstUnreadId = shallowRef<string | null>(null);
  const olderLoading = shallowRef(false);
  const hasOlder = shallowRef(false);
  const olderRequests = createRequestGuard();

  watch(
    currentChatUserId,
    () => {
      pendingChanges.clear();
      firstUnreadId.value = null;
      olderRequests.invalidate();
      olderLoading.value = false;
      hasOlder.value = false;
    },
    { flush: "sync" }
  );

  async function loadOlder(): Promise<boolean> {
    const peer = currentChatUserId.value,
      owner = currentUserId.value;
    const before = peer && messages.value.get(peer)?.[0]?.id;

    if (!owner || !peer || !before || olderLoading.value || !hasOlder.value)
      return false;

    const valid = olderRequests.begin();

    olderLoading.value = true;
    try {
      const response = await useFetch<Message[]>(
        `/users/${owner}/messages/${peer}?limit=50&before=${encodeURIComponent(
          before
        )}`,
        { method: FETCH_METHOD.get }
      );

      if (!valid()) return false;
      if (!isSuccessStatus(response.status))
        throw new Error("История не загрузилась");

      const thread = messages.value.get(peer) ?? [];

      if (thread[0]?.id !== before) return false;

      const seen = new Set(thread.map((row) => row.id));
      const rows = response.data
        .filter((row) => !seen.has(row.id))
        .map(historyRow);

      hasOlder.value = response.data.length === 50 && !!rows.length;
      messages.value.set(peer, [...rows, ...thread]);

      return rows.length > 0;
    } finally {
      if (valid()) {
        olderLoading.value = false;
        if (!isMessagesLoading.value) pendingChanges.clear();
      }
    }
  }

  const openChat = async (userId: string, otherUserId: string) => {
    const requestRevision = sessionRevision;

    currentChatUserId.value = otherUserId;

    const firstUnread = conversations.value.find(
      (item) => item.otherUser.id === otherUserId
    )?.firstUnreadId;
    const history = await fetchMessages(userId, otherUserId);

    if (
      requestRevision === sessionRevision &&
      currentChatUserId.value === otherUserId &&
      history &&
      !isMessagesError.value
    ) {
      firstUnreadId.value =
        firstUnread ??
        history.find((row) => row.senderId === otherUserId && !row.isRead)
          ?.id ??
        null;

      markAsRead(otherUserId);
    }
  };

  const closeChat = (remember = false): void => {
    messageRequests.invalidate();
    isMessagesLoading.value = false;
    rememberedChatUserId.value = remember ? currentChatUserId.value : null;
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
    rememberedChatUserId,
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
    loadOlder,
    hasOlder,
    olderLoading,
    firstUnreadId,
    sendMessage,
    changeMessage,
    setTyping,
    isPeerTyping,
    markAsRead,
    openChat,
    closeChat,
  };
});
