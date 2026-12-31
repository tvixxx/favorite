<script setup lang="ts">
import {
  ref,
  shallowRef,
  computed,
  onMounted,
  onBeforeUnmount,
  watch,
  nextTick,
} from "vue";
import { useMediaQuery } from "@vueuse/core";
import { useRoute, useRouter } from "vue-router";
import { useChatStore, useUserStatusStore, useFriendsStore } from "@/stores";
import { useMainStore } from "@/state/state";
import type { Message } from "@/stores/chat/chatStore";
import type { UserMovie } from "@/stores/movies/types/movies.types";
import { type ChatFilm, previewText } from "@/components/Chat/chat-model";
import { formatUserMovieShareTitle } from "@/utils/movieShareTitle";
import { useVisualViewport } from "@/composable/useVisualViewport";
import { useChatDraft } from "@/components/Chat/useChatDraft";
import { useChatFilms } from "@/components/Chat/useChatFilms";
import ChatAvatar from "@/components/Chat/ChatAvatar.vue";
import ChatFilmDetail from "@/components/Chat/ChatFilmDetail.vue";
import ChatTimeline from "@/components/Chat/ChatTimeline.vue";
import ChatShelf from "@/components/Chat/ChatShelf.vue";
import ChatPicker from "@/components/Chat/ChatPicker.vue";
import ChatWallpaper from "@/components/Chat/ChatWallpaper.vue";
import BaseModal from "@/components/BaseModal/BaseModal.vue";
import ChatMessageInput from "@/components/ChatMessageInput/ChatMessageInput.vue";
import HeroHeader from "@/components/HeroHeader/HeroHeader.vue";
import SocialHubTabs from "@/components/SocialHubTabs/SocialHubTabs.vue";
import BaseIcon from "@/components/BaseIcon/BaseIcon.vue";
import RowsSkeleton from "@/components/Skeleton/RowsSkeleton.vue";
import { useMinLoading } from "@/components/Skeleton/useMinLoading";
import StateBlock from "@/components/StateBlock/StateBlock.vue";
import { STATE_PRESETS } from "@/components/StateBlock/stateBlockPresets";
import { useDateTime } from "@/composable/useDateTime";

const route = useRoute();
const router = useRouter();
const isMobile = useMediaQuery("(max-width: 768px)");
let routeReady = false;
let isActive = true;
const chatStore = useChatStore();
const userStatusStore = useUserStatusStore();
const friendsStore = useFriendsStore();
const mainStore = useMainStore();
const { formatInstant } = useDateTime();

const showConversationsSkeleton = useMinLoading(
  () => chatStore.isLoading && !chatStore.hasLoadedConversations
);

const userId = computed(() => mainStore.userData?.id || "");

const peer = computed(() => chatStore.currentChatUserId);

onBeforeUnmount(() => {
  isActive = false;
  if (peer.value) chatStore.closeChat(!isMobile.value);
});

const { draft, writing, focus, update, send } = useChatDraft(peer);
const viewport = useVisualViewport();
const wide = useMediaQuery("(min-width: 1120px)");
const query = shallowRef("");
const date = shallowRef("");
const folded = shallowRef(false);
const sheet = shallowRef(false);
const friendPicker = shallowRef(false);
const wallpaper = shallowRef(false);
const pickerOpen = shallowRef(false);
const pollPicker = shallowRef(false);
const detailOpen = shallowRef(false);
const detailKey = shallowRef(0);
const detail = shallowRef<ChatFilm | null>(null);
const timeline = ref<InstanceType<typeof ChatTimeline> | null>(null);
const chatInputRef = ref<InstanceType<typeof ChatMessageInput> | null>(null);
const { films, byId, failed, loading, reload } = useChatFilms(
  userId,
  peer,
  computed(() => chatStore.currentMessages),
  computed(() => chatStore.isConnected)
);
const unreadOnly = shallowRef(false);
const unreadChats = computed(() =>
  chatStore.conversations.filter((item) => item.unreadCount > 0)
);
const list = computed(() => {
  const match = query.value.trim().toLocaleLowerCase();

  return (
    unreadOnly.value ? unreadChats.value : chatStore.conversations
  ).filter(
    (item) =>
      !match || item.otherUser.fullName?.toLocaleLowerCase().includes(match)
  );
});

watch(peer, () => {
  date.value = "";
  sheet.value = false;
  pickerOpen.value = false;
  detailOpen.value = false;
  detail.value = null;
  wallpaper.value = false;
  query.value = "";
});

watch(wide, () => {
  sheet.value = false;
});

watch(writing, () => timeline.value?.preserveBottom());

const reloadConversations = (): void => {
  if (userId.value) {
    void chatStore.fetchConversations(userId.value);
  }
};

const selectedConversation = computed(() => {
  if (!chatStore.currentChatUserId) {
    return null;
  }

  return chatStore.conversations.find(
    (c) => c.otherUser.id === chatStore.currentChatUserId
  );
});

const selectedUser = computed(
  () =>
    selectedConversation.value?.otherUser ??
    friendsStore.friends.find(
      (entry) => entry.friend.id === chatStore.currentChatUserId
    )?.friend
);

const isOtherUserOnline = computed(() => {
  if (!chatStore.currentChatUserId) {
    return false;
  }

  return userStatusStore.isUserOnline(chatStore.currentChatUserId);
});

const selectConversation = async (otherUserId: string): Promise<void> => {
  friendPicker.value = false;
  if (chatStore.currentChatUserId === otherUserId) return;
  await router.push({ name: "chat", params: { userId: otherUserId } });
};

const showConversationList = (): void => {
  chatStore.closeChat();
  void router.push("/chat");
};

const peerName = computed(() => selectedUser.value?.fullName || "Собеседник");

function toggleShelf(): void {
  if (wide.value) {
    timeline.value?.preserveBottom();
    folded.value = !folded.value;
  } else sheet.value = true;
}

function focusField(event: FocusEvent, active: boolean): void {
  if (event.target instanceof HTMLTextAreaElement) focus(active);
}

function startPicker(): void {
  sheet.value = false;
  pollPicker.value = false;
  pickerOpen.value = true;
}

function attachMovie(row: UserMovie, origin?: DOMRect): void {
  pickerOpen.value = false;
  chatInputRef.value?.attach(
    { movieId: row.movieId, title: formatUserMovieShareTitle(row) },
    row.movie.imageThumbnailUrl || row.movie.imageUrl,
    origin
  );
}

function openFilm(id: string): void {
  const film = byId.value.get(id);

  if (!film) return;
  sheet.value = false;
  detail.value = film;
  detailKey.value++;
  void nextTick(() => {
    if (detail.value === film) detailOpen.value = true;
  });
}

function shareFilm(film: ChatFilm): void {
  detailOpen.value = false;
  chatInputRef.value?.attach(
    {
      movieId: film.id,
      title: film.title + (film.isSerial ? " (сериал)" : ""),
    },
    film.poster?.thumbnailUrl || film.poster?.url
  );
}

function locate(id: string): void {
  detailOpen.value = false;
  void nextTick(() => timeline.value?.locate(id));
}

function replyTo(row: Message): void {
  draft.value.reply = row;
  timeline.value?.preserveBottom();
  void nextTick(() => chatInputRef.value?.focus());
}

async function sendMessage(wire?: string): Promise<void> {
  const content =
    wire ?? chatInputRef.value?.composeWire?.() ?? draft.value.text;

  if (await send(content)) timeline.value?.showLatest();
}

async function sendPoll(ids: string[]): Promise<void> {
  if (await send("Выбираем вместе", ids)) {
    pickerOpen.value = false;
    timeline.value?.showLatest();
  }
}

const goToFriends = () => {
  router.push("/friends");
};

const formatTime = (dateString: string) => {
  const date = new Date(dateString);
  const now = new Date();
  const diff = now.getTime() - date.getTime();
  const hours = Math.floor(diff / (1000 * 60 * 60));

  if (hours < 24) {
    return formatInstant(date, {
      hour: "2-digit",
      minute: "2-digit",
    });
  } else {
    return formatInstant(date, {
      day: "2-digit",
      month: "2-digit",
    });
  }
};

async function openRouteConversation(): Promise<void> {
  const paramPeerId = route.params.userId;

  if (typeof paramPeerId === "string" && paramPeerId) {
    await chatStore.openChat(userId.value, paramPeerId);

    return;
  }

  if (isMobile.value) {
    chatStore.closeChat();

    return;
  }

  const rememberedPeer = peer.value ?? chatStore.rememberedChatUserId;

  if (rememberedPeer) {
    const stillPresent = chatStore.conversations.some(
      (c) => c.otherUser.id === rememberedPeer
    );

    if (stillPresent) {
      await chatStore.openChat(userId.value, rememberedPeer);

      return;
    }

    chatStore.closeChat();
  }

  if (chatStore.conversations.length === 1) {
    await chatStore.openChat(
      userId.value,
      chatStore.conversations[0].otherUser.id
    );
  }
}

watch(
  () => route.params.userId,
  () => {
    if (routeReady && isActive && route.name === "chat")
      void openRouteConversation();
  }
);

onMounted(async () => {
  if (!userId.value) return;
  if (isMobile.value) chatStore.closeChat();
  void friendsStore.fetchFriends(userId.value).catch(() => undefined);
  await chatStore.fetchConversations(userId.value);
  if (!isActive) return;
  routeReady = true;
  await openRouteConversation();
});
</script>
<template>
  <div
    class="chat-page-shell"
    :class="{ active: !!peer, writing: writing && isMobile }"
    :style="isMobile && writing ? viewport : undefined"
  >
    <div class="hub">
      <HeroHeader
        section="chat"
        title="Чат"
        :count="
          chatStore.hasLoadedConversations
            ? chatStore.conversations.length
            : undefined
        "
      >
        <SocialHubTabs :unread-count="chatStore.totalUnreadCount" />
        <template #action>
          <button
            type="button"
            class="hero-action"
            aria-label="Начать диалог с другом"
            title="Начать диалог с другом"
            @click="friendPicker = true"
          >
            <BaseIcon name="ph:pencil-simple" /><span>Написать</span>
          </button>
        </template>
      </HeroHeader>
      <div class="focus-tools">
        <div class="section-tabs" role="group" aria-label="Диалоги">
          <button
            type="button"
            :aria-pressed="!unreadOnly"
            @click="unreadOnly = false"
          >
            Все
            <span
              v-if="chatStore.hasLoadedConversations"
              class="section-count"
              >{{ chatStore.conversations.length }}</span
            >
          </button>
          <button
            type="button"
            :aria-pressed="unreadOnly"
            @click="unreadOnly = true"
          >
            Непрочитанные
            <span
              v-if="chatStore.hasLoadedConversations"
              class="section-count"
              >{{ unreadChats.length }}</span
            >
          </button>
        </div>
        <label class="section-search"
          ><BaseIcon name="ph:magnifying-glass" /><input
            v-model="query"
            type="search"
            placeholder="Поиск по имени"
            aria-label="Поиск по имени"
            maxlength="200"
        /></label>
      </div>
    </div>
    <div
      class="chat-page"
      :class="{ 'chat-page--conversation': !!peer, folded }"
    >
      <div class="chat-page__sidebar">
        <RowsSkeleton
          v-if="showConversationsSkeleton"
          contacts
          :count="7"
          :badge="false"
        />
        <StateBlock
          v-else-if="chatStore.isError"
          variant="error"
          icon="ph:warning-circle"
          title="Диалоги не загрузились"
          description="Не удалось получить список диалогов. Попробуйте обновить."
          :actions="[
            {
              label: 'Обновить',
              icon: 'ph:arrow-clockwise',
              kind: 'primary',
              onClick: reloadConversations,
            },
          ]"
        />

        <div v-else-if="list.length > 0" class="chat-page__conversations">
          <button
            v-for="item in list"
            :key="item.otherUser.id"
            type="button"
            class="conversation-item"
            :class="{
              'conversation-item--active':
                chatStore.currentChatUserId === item.otherUser.id,
              'conversation-item--unread': item.unreadCount > 0,
            }"
            @click="selectConversation(item.otherUser.id)"
          >
            <ChatAvatar
              :id="item.otherUser.id"
              :name="item.otherUser.fullName"
              :src="item.otherUser.avatarThumbnailUrl"
              :online="userStatusStore.isUserOnline(item.otherUser.id)"
            />
            <div class="conversation-item__content">
              <div class="conversation-item__header">
                <span
                  class="conversation-item__username"
                  :title="item.otherUser.fullName"
                  >{{ item.otherUser.fullName }}</span
                >
                <span class="conversation-item__time">{{
                  formatTime(item.lastMessage.createdAt)
                }}</span>
              </div>
              <div class="conversation-item__message">
                <span
                  class="conversation-item__preview"
                  :class="{
                    'conversation-item__preview--unread': item.unreadCount > 0,
                  }"
                >
                  {{ previewText(item.lastMessage.content) }}
                </span>
                <Transition name="badge"
                  ><span
                    v-if="item.unreadCount > 0"
                    class="conversation-item__badge"
                    :title="String(item.unreadCount)"
                    >{{
                      item.unreadCount > 99 ? "99+" : item.unreadCount
                    }}</span
                  ></Transition
                >
              </div>
            </div>
          </button>
        </div>

        <div v-else-if="query.trim() || unreadOnly" class="not-found">
          {{ query.trim() ? "Нет совпадений" : "Нет непрочитанных диалогов" }}
          <button
            type="button"
            @click="
              query = '';
              unreadOnly = false;
            "
          >
            Сбросить
          </button>
        </div>
        <StateBlock
          v-else
          v-bind="STATE_PRESETS.chatListEmpty"
          :actions="[
            {
              label: 'К друзьям',
              icon: 'ph:users-three',
              kind: 'primary',
              onClick: goToFriends,
            },
          ]"
        />
      </div>

      <section :key="peer ?? 'empty'" class="chat-page__main">
        <StateBlock
          v-if="!peer"
          class="empty"
          variant="empty"
          icon="ph:chats-circle"
          title="Выберите диалог"
          description="Откройте переписку слева или начните новую в разделе «Друзья»."
        />
        <template v-else>
          <ChatWallpaper v-model="wallpaper" :owner="userId" :peer="peer" />
          <div class="chat-page__header">
            <button
              class="chat-page__header-back circle"
              type="button"
              aria-label="К списку диалогов"
              @click="showConversationList"
            >
              <BaseIcon name="ph:arrow-left" />
            </button>
            <ChatAvatar
              :id="peer"
              :name="peerName"
              :online="isOtherUserOnline"
              :src="selectedConversation?.otherUser.avatarThumbnailUrl"
            />
            <div class="header-info">
              <span class="chat-page__header-username" :title="peerName">{{
                peerName
              }}</span>
              <small
                :class="{
                  typing: chatStore.isPeerTyping,
                  online: isOtherUserOnline && !date,
                }"
                >{{
                  chatStore.isPeerTyping
                    ? "Печатает…"
                    : date || (isOtherUserOnline ? "В сети" : "Не в сети")
                }}</small
              >
            </div>
            <button
              class="circle"
              type="button"
              aria-label="Фон диалога"
              title="Фон диалога"
              @click="wallpaper = true"
            >
              <BaseIcon name="ph:image" />
            </button>
            <button
              v-if="!wide || folded"
              class="films-button"
              type="button"
              aria-label="Фильмы в чате"
              @click="toggleShelf"
            >
              <BaseIcon name="ph:bookmarks-simple" /><span>Фильмы</span
              ><small v-if="films.length">{{ films.length }}</small>
            </button>
          </div>
          <ChatTimeline
            ref="timeline"
            :owner="userId"
            :peer="peer"
            :peer-name="peerName"
            :peer-avatar="selectedConversation?.otherUser.avatarThumbnailUrl"
            :mobile="isMobile"
            :films="byId"
            @back="showConversationList"
            @date="date = $event"
            @reply="replyTo"
            @open="openFilm"
            @attach="startPicker"
          />
          <div class="composer">
            <div class="reply" v-if="draft.reply">
              <button type="button" @click="locate(draft.reply.id)">
                <strong>{{
                  draft.reply.senderId === userId ? "Вы" : peerName
                }}</strong
                ><span>{{ previewText(draft.reply.content) }}</span>
              </button>
              <button
                type="button"
                class="circle"
                aria-label="Отменить ответ"
                @click="draft.reply = undefined"
              >
                <BaseIcon name="ph:x" />
              </button>
            </div>
            <div v-if="draft.error" role="alert" class="failure">
              {{ draft.error }}
              <button type="button" @click="sendMessage()">Повторить</button>
            </div>
            <div
              class="chat-page__input"
              @focusin="focusField($event, true)"
              @focusout="focusField($event, false)"
            >
              <button
                type="button"
                class="circle chat-page__attach"
                aria-label="Прикрепить фильм из коллекции"
                title="Прикрепить фильм"
                @click="startPicker"
              >
                <BaseIcon name="ph:film-slate" />
              </button>
              <button
                type="button"
                class="circle together"
                aria-label="Выбираем вместе"
                title="Выбираем вместе"
                @click="
                  pollPicker = true;
                  pickerOpen = true;
                "
              >
                <BaseIcon name="ph:users" />
              </button>
              <ChatMessageInput
                ref="chatInputRef"
                :model-value="draft.text"
                v-model:attachments="draft.chips"
                :user-id="userId"
                @update:model-value="update"
                @send="sendMessage"
              />
              <button
                type="button"
                class="chat-page__send circle"
                :disabled="!draft.text.trim() || draft.sending"
                aria-label="Отправить"
                @click="sendMessage()"
              >
                <BaseIcon
                  name="ph:paper-plane-right-fill"
                  :width="18"
                  :height="18"
                />
              </button>
            </div>
          </div>
        </template>
      </section>
      <aside v-if="peer && wide" class="shelf" :inert="folded">
        <ChatShelf
          :key="peer"
          :films="films"
          :loading="loading"
          :failed="failed"
          @retry="reload"
          @open="openFilm"
          @fold="toggleShelf"
          @attach="startPicker"
        />
      </aside>
    </div>
    <BaseModal v-model="sheet" layout="form" hide-footer>
      <template #title>Фильмы в чате</template>
      <template #body
        ><ChatShelf
          v-if="peer"
          sheet
          :films="films"
          :loading="loading"
          :failed="failed"
          @open="openFilm"
          @retry="reload"
          @attach="startPicker"
      /></template>
    </BaseModal>
    <BaseModal v-model="friendPicker" layout="form" hide-footer>
      <template #title>Новый диалог</template>
      <template #body>
        <button
          v-for="{ friend } in friendsStore.friends"
          :key="friend.id"
          class="friend"
          type="button"
          @click="selectConversation(friend.id)"
        >
          <ChatAvatar
            :id="friend.id"
            :name="friend.fullName"
            :online="userStatusStore.isUserOnline(friend.id)"
          />
          <span class="friend-name" :title="friend.fullName">{{
            friend.fullName
          }}</span>
        </button>
        <span
          v-if="!friendsStore.friends.length && friendsStore.loading.friends"
          >Загрузка друзей…</span
        >
        <button
          v-else-if="!friendsStore.friends.length"
          type="button"
          class="friend"
          @click="goToFriends"
        >
          К друзьям
        </button>
      </template>
    </BaseModal>
    <ChatPicker
      v-if="peer"
      :key="peer"
      v-model="pickerOpen"
      :owner="userId"
      :sending="draft.sending"
      :poll="pollPicker"
      @attach="attachMovie"
      @send="sendPoll"
    />
    <ChatFilmDetail
      v-if="detail && peer"
      :key="detailKey"
      v-model="detailOpen"
      :film="detail"
      :owner="userId"
      @changed="reload"
      @locate="locate"
      @share="shareFilm"
    />
  </div>
</template>
<style scoped lang="scss">
@use "@/styles/media" as *;
@use "@/styles/scrollbar" as *;
.chat-page-shell {
  --paper: var(--fv-color-bg-primary);
  --mist: var(--fv-color-bg-secondary);
  --ink: var(--fv-color-text-primary);
  --muted: var(--fv-color-text-secondary);
  --brand: var(--fv-color-brand);
  --rose: color-mix(in srgb, var(--brand) 11%, var(--paper));
  --mark: color-mix(in srgb, var(--brand) 77%, var(--ink));
  --avatar: 48px;
  --contact-height: 76px;
  --contact-padding: 14px 12px;
  --contact-gap: 13px;
  --left: clamp(280px, 23vw, 316px);
  color: var(--ink);
  font: 400 15px/1.35 var(--fv-font-ui);
  text-align: left;
  display: flex;
  flex-direction: column;
  max-width: 1360px;
  margin: 0 auto;
  width: 100%;
  padding: 22px 26px 26px;
  height: calc(100dvh - var(--fv-topbar-height));
  @include mediaMin(769px) {
    min-height: 540px;
  }
  box-sizing: border-box;
}
button,
input {
  font: inherit;
  background: none;
  border: none;
  color: inherit;
  padding: 0;
  min-width: 0;
}
button {
  cursor: pointer;
  transition: background 0.14s, color 0.14s, transform 0.14s var(--fv-ease);
}
button:disabled {
  opacity: 0.55;
  cursor: default;
}
button:active:enabled {
  transform: scale(0.97);
}
.chat-page {
  min-height: 0;
  flex: 1;
  display: grid;
  grid-template-columns: var(--left) minmax(0, 1fr);
  gap: 14px;
  transition: grid-template-columns 0.28s var(--fv-ease);
}
.chat-page__sidebar,
.chat-page__main,
.shelf {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  background: var(--paper);
  box-shadow: 0 2px 6px #10121a04, 0 6px 20px #16213708;
  border-radius: 24px;
  overflow: hidden;
}
.chat-page__main {
  position: relative;
  isolation: isolate;
}
.empty {
  margin: auto;
}
.conversation-item,
.conversation-item__header,
.conversation-item__message,
.chat-page__header,
.reply,
.chat-page__input,
.failure {
  display: flex;
  align-items: center;
}
.hub {
  flex: none;
  min-width: 0;
  margin-bottom: 16px;
}
.circle,
.films-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 40px;
  height: 40px;
  border-radius: 50%;
  background: var(--mist);
}
.circle:hover:enabled,
.films-button:hover {
  background: var(--fv-color-bg-hover);
}
.chat-page__input:focus-within {
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--brand) 55%, transparent);
}
.chat-page__conversations {
  flex: 1;
  overflow: auto;
  padding: 10px 10px 12px;
  @include customScrollbar();
}
.conversation-item {
  position: relative;
  gap: var(--contact-gap);
  text-align: left;
  padding: var(--contact-padding);
  height: var(--contact-height);
  border-radius: 16px;
  width: 100%;
  box-sizing: border-box;
  margin-bottom: 2px;
}
.conversation-item:hover {
  background: var(--mist);
}
.conversation-item--unread {
  background: color-mix(in srgb, var(--fv-color-accent) 6%, var(--paper));
}
.conversation-item--active,
.conversation-item--active:hover {
  background: var(--rose);
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--brand) 9%, transparent);
}
.conversation-item--active:before {
  content: "";
  position: absolute;
  left: 1px;
  width: 3px;
  height: 34px;
  background: var(--brand);
  border-radius: 8px;
}
.conversation-item__content {
  flex: 1;
  min-width: 0;
  display: grid;
  grid-template-columns: 100%;
  gap: 5px;
}
.conversation-item__header,
.conversation-item__message {
  gap: 4px;
  height: 20px;
}
.conversation-item__username,
.conversation-item__preview,
.chat-page__header-username,
.reply span {
  display: block;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.conversation-item__username {
  font-weight: 500;
}
.conversation-item--active .conversation-item__username,
.conversation-item--unread .conversation-item__username {
  font-weight: 700;
}
.conversation-item__time,
.conversation-item__badge {
  flex: none;
  margin-left: auto;
  color: var(--muted);
  font-size: 12px;
}
.conversation-item__preview {
  font-size: 14px;
  color: var(--muted);
}
.conversation-item__preview--unread {
  color: var(--ink);
  font-weight: 500;
}
.conversation-item__badge {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 9ch;
  white-space: nowrap;
  line-height: 19px;
  text-align: center;
  place-items: center;
  min-width: 19px;
  height: 19px;
  padding: 0 5px;
  color: white;
  font-size: 11px;
  background: var(--fv-color-brand-button);
  border-radius: 16px;
  box-sizing: border-box;
}
.badge-enter-active,
.badge-leave-active {
  transition: transform 0.16s, opacity 0.16s;
}
.badge-enter-from,
.badge-leave-to {
  transform: scale(0.6);
  opacity: 0;
}
.not-found {
  margin: 18px auto;
  color: var(--muted);
}
.not-found button {
  color: var(--fv-color-link);
}
.chat-page__header {
  --avatar: 44px;
  background: var(--paper);
  min-height: 68px;
  flex: none;
  padding: 10px 20px;
  gap: 10px;
  box-sizing: border-box;
  border-bottom: 1px solid var(--fv-color-border);
}
.header-info {
  flex: 1;
  min-width: 0;
}
.chat-page__header-username {
  font-weight: 500;
  font-size: 17px;
}
.header-info small {
  color: var(--muted);
  font-size: 13px;
}
.header-info .online {
  color: color-mix(in srgb, var(--fv-color-positive) 55%, var(--ink));
}
.header-info .typing {
  color: var(--mark);
  animation: typing 0.75s infinite alternate;
}
@keyframes typing {
  to {
    opacity: 0.56;
  }
}
.chat-page__header-back {
  display: none;
}
.films-button {
  width: auto;
  padding: 0 12px;
  gap: 6px;
  border-radius: 24px;
  font-weight: 500;
  font-size: 14px;
}
.films-button small {
  color: var(--muted);
}
.composer {
  flex: none;
  position: relative;
  z-index: 4;
  background: var(--paper);
  padding: 12px 16px;
  border-top: 1px solid var(--fv-color-border);
}
.friend {
  display: flex;
  align-items: center;
  width: 100%;
  padding: 10px;
  gap: 12px;
  border-radius: 12px;
  text-align: left;
  overflow-wrap: anywhere;
  --avatar: 40px;
}
.friend-name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.friend:hover {
  background: var(--fv-color-bg-secondary);
}
.chat-page__main
  :deep(.wall:not(.plain) ~ .history .entry:not(.poll) .context) {
  background: color-mix(in srgb, var(--paper) 90%, transparent);
  color: var(--ink);
}
.chat-page__input {
  padding: 6px;
  gap: 4px;
  border-radius: 17px;
  background: var(--mist);
}
.chat-page__input :deep(textarea.ant-input) {
  padding: 8px 3px !important;
  font: 400 16px/22px var(--fv-font-ui);
  border: none;
  outline: none;
  background: transparent;
  resize: none;
  box-shadow: none;
  max-height: 22dvh;
}
.chat-page__send {
  color: white;
  background: var(--fv-color-brand-button);
  border-radius: 13px;
}
.chat-page__send:hover:enabled {
  background: var(--fv-color-brand-hover);
}
.chat-page__attach {
  color: var(--muted);
}
.together {
  color: var(--mark);
  background: var(--paper);
}
.reply,
.failure {
  justify-content: space-between;
  font-size: 14px;
  gap: 10px;
  margin-bottom: 8px;
  color: var(--mark);
}
.reply button:first-child {
  text-align: left;
  padding: 4px 10px;
  border-left: 3px solid var(--brand);
  border-radius: 8px;
}
.reply span {
  color: var(--muted);
}
.failure button {
  flex: none;
  text-decoration: underline;
}
.shelf {
  padding: 16px 14px;
  overflow-y: auto;
  box-sizing: border-box;
  @include customScrollbar();
}
@include mediaMin(1120px) {
  .chat-page--conversation {
    grid-template-columns: var(--left) minmax(0, 1fr) clamp(276px, 22vw, 304px);
  }
  .chat-page--conversation.folded {
    grid-template-columns: var(--left) minmax(0, 1fr) 0;
  }
  .folded .shelf {
    visibility: hidden;
    padding-inline: 0;
  }
}
@include mediaMax(1119px) {
  .chat-page-shell {
    padding-inline: 16px;
  }
  .chat-page {
    gap: 12px;
  }
  .chat-page__header {
    padding-inline: 14px;
  }
}
@include mediaMax(959px) {
  .chat-page-shell {
    --avatar: 40px;
    --contact-height: 68px;
    --contact-padding: 12px 10px;
    --contact-gap: 9px;
  }
  .films-button span {
    display: none;
  }
  .conversation-item__preview {
    font-size: 13px;
  }
}
@include mediaMax($tablet) {
  .chat-page-shell {
    --avatar: 46px;
    --contact-height: 74px;
    --contact-gap: 12px;
    padding: 14px 16px 12px;
    height: calc(
      100dvh - var(--fv-topbar-height) - var(--fv-mobile-tabbar-height) -
        env(safe-area-inset-bottom, 0px)
    );
  }
  .chat-page-shell.active {
    padding: 0;
  }
  .chat-page {
    display: flex;
    overflow: hidden;
  }
  .chat-page__sidebar {
    flex: 1;
    animation: back 0.26s var(--fv-ease);
  }
  .chat-page__main,
  .active .hub,
  .active .chat-page__sidebar {
    display: none;
  }
  .active .chat-page__main {
    display: flex;
    width: 100%;
    border-radius: 0;
    animation: enter 0.26s var(--fv-ease);
  }
  .chat-page__header {
    --avatar: 35px;
    min-height: 54px;
    padding: 6px 10px 6px 4px;
    gap: 6px;
  }
  .chat-page__header-username {
    font-size: 16px;
  }
  .chat-page__header .circle {
    display: flex;
    background: transparent;
  }
  .composer {
    padding: 9px 10px calc(9px + env(safe-area-inset-bottom));
  }
  .chat-page__input {
    gap: 2px;
    border-radius: 28px;
  }
  .chat-page__send {
    border-radius: 50%;
  }
  .chat-page-shell.writing {
    position: fixed;
    inset: 0;
    height: 100dvh;
    background: var(--mist);
    z-index: 120;
  }
  .chat-page__input :deep(.chat-message-input__mention) {
    left: -86px;
    right: -43px;
  }
  @keyframes enter {
    from {
      transform: translateX(26%);
      opacity: 0.45;
    }
  }
  @keyframes back {
    from {
      transform: translateX(-26%);
      opacity: 0.45;
    }
  }
}
@include mediaMax(380px) {
  .chat-page-shell {
    --contact-padding: 12px 6px;
    --contact-gap: 9px;
  }
  .chat-page-shell:not(.active) {
    padding-inline: 10px;
  }
  .films-button small {
    display: none;
  }
  .chat-page__header {
    gap: 3px;
  }
  .chat-page__input .circle {
    width: 36px;
    height: 36px;
  }
  .composer {
    padding-inline: 7px;
  }
  .chat-page__input :deep(.chat-message-input__mention) {
    left: -76px;
    right: -38px;
  }
}
@include mediaMax(359px) {
  .chat-page__header :deep(.chat-avatar) {
    display: none;
  }
}
@include mediaMaxHeight(515px) {
  .chat-page-shell {
    padding-block: 6px;
  }
  .chat-page-shell:not(.active) {
    min-height: 450px;
  }
  .chat-page-shell.active .hub {
    margin-bottom: 4px;
  }

  .composer {
    padding-block: 5px;
  }
  .chat-page__header {
    padding-block: 4px;
    min-height: 46px;
  }
}
@include mediaReducedMotion {
  .chat-page,
  .chat-page__sidebar,
  .active .chat-page__main,
  .header-info .typing,
  .badge-enter-active,
  .badge-leave-active,
  button {
    animation: none;
    transition: none;
  }
}
</style>
