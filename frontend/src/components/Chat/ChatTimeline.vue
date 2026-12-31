<script setup lang="ts">
import {
  computed,
  nextTick,
  onScopeDispose,
  shallowRef,
  toRef,
  watch,
} from "vue";
import { useResizeObserver } from "@vueuse/core";
import { message as notice } from "ant-design-vue";
import { useChatStore, type Message } from "@/stores/chat/chatStore";
import { useMainStore } from "@/state/state";
import { useChatMessageMotion } from "@/composable/useChatMessageMotion";
import { useDateTime } from "@/composable/useDateTime";
import { pluralize } from "@/utils/plural.utils";
import BaseModal from "@/components/BaseModal/BaseModal.vue";
import BaseIcon from "@/components/BaseIcon/BaseIcon.vue";
import SkeletonBar from "@/components/Skeleton/SkeletonBar.vue";
import StateBlock from "@/components/StateBlock/StateBlock.vue";
import { STATE_PRESETS } from "@/components/StateBlock/stateBlockPresets";
import ChatMessageContent from "@/components/ChatMessageContent/ChatMessageContent.vue";
import ChatPoll from "./ChatPoll.vue";
import { grouped, previewText, reactions, type ChatFilm } from "./chat-model";
import { useMessageGestures } from "./useMessageGestures";

const props = defineProps<{
  owner: string;
  peer: string;
  peerName: string;
  peerAvatar?: string | null;
  films: Map<string, ChatFilm>;
  mobile: boolean;
}>();
const emit = defineEmits<{
  open: [id: string];
  reply: [item: Message];
  back: [];
  date: [value: string];
  attach: [];
}>();
const main = useMainStore();
const chat = useChatStore();
const { formatInstant, dateKey } = useDateTime();
const feed = shallowRef<HTMLElement | null>(null);
const menu = shallowRef(false);
const chosen = shallowRef<Message | null>(null);
const located = shallowRef("");
let highlight: ReturnType<typeof setTimeout> | undefined;
let disposed = false;
const { pendingCount, showLatest, onScroll, stopFollowing } =
  useChatMessageMotion(
    feed,
    () => chat.currentMessages,
    () => props.peer,
    () => chat.isMessagesLoading,
    toRef(props, "owner")
  );
const marker = computed(() =>
  pendingCount.value
    ? chat.currentMessages[chat.currentMessages.length - pendingCount.value]?.id
    : chat.firstUnreadId
);
const rows = computed(() => {
  const today = dateKey(new Date());
  const days = chat.currentMessages.map((item) => dateKey(item.createdAt));

  return chat.currentMessages.map((item, k, items) => {
    const day = days[k];
    const split = k === 0 || day !== days[k - 1];
    const label =
      day === today
        ? "Сегодня"
        : formatInstant(item.createdAt, {
            day: "numeric",
            month: "long",
            year: "numeric",
          });

    return {
      item,
      day: split ? label : "",
      mine: item.senderId === props.owner,
      joined: !split && grouped(items[k - 1], item) && item.id !== marker.value,
      continued:
        day === days[k + 1] &&
        grouped(item, items[k + 1]) &&
        items[k + 1]?.id !== marker.value,
      time: formatInstant(item.createdAt, {
        hour: "2-digit",
        minute: "2-digit",
      }),
    };
  });
});

function showMenu(id: string): void {
  const item = chat.currentMessages.find((m) => m.id === id);

  if (!item || menu.value) return;
  chosen.value = item;
  menu.value = true;
}

const gestures = useMessageGestures(showMenu, () => {
  if (props.mobile) emit("back");
});

function respond(): void {
  if (chosen.value) emit("reply", chosen.value);
  menu.value = false;
}

async function react(item: Message, emoji: string): Promise<void> {
  menu.value = false;
  try {
    await chat.changeMessage(item.id, {
      reaction: item.myReaction === emoji ? null : emoji,
    });
  } catch {
    notice.error("Реакция не сохранилась. Попробуйте ещё раз.");
  }
}

function pinned(): boolean {
  const el = feed.value;

  return !!el && el.scrollHeight - el.scrollTop - el.clientHeight < 48;
}

let followingLatest = true;

useResizeObserver(feed, () => {
  if (followingLatest && !pendingCount.value && !chat.olderLoading)
    showLatest();
});

function scroll(): void {
  followingLatest = pinned();
  onScroll();
  if (!feed.value) return;

  const offset = feed.value.getBoundingClientRect().top + 14;
  const dates = feed.value.querySelectorAll<HTMLElement>(".day");
  let date = "";

  if (!pinned())
    for (const el of dates) {
      if (el.getBoundingClientRect().top > offset) break;
      date = el.textContent ?? "";
    }

  emit("date", date);
}

function retry(): void {
  void chat.fetchMessages(props.owner, props.peer);
}

async function earlier(): Promise<boolean> {
  const el = feed.value;

  if (!el) return false;

  const height = el.scrollHeight;
  const top = el.scrollTop;

  try {
    const loaded = await chat.loadOlder();

    await nextTick();
    if (loaded && !disposed) el.scrollTop = top + el.scrollHeight - height;

    return loaded;
  } catch {
    notice.error("Не удалось загрузить историю");

    return false;
  }
}

async function locate(id: string): Promise<void> {
  stopFollowing();
  while (
    !disposed &&
    !chat.currentMessages.some((m) => m.id === id) &&
    chat.hasOlder
  ) {
    if (!(await earlier())) break;
  }

  if (disposed) return;
  await nextTick();

  const element = Array.from(
    feed.value?.querySelectorAll<HTMLElement>("[data-chat-message]") ?? []
  ).find((el) => el.dataset.chatMessage === id);

  if (!element) {
    notice.info("Сообщение недоступно");

    return;
  }

  element.scrollIntoView({
    block: "center",
    behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ? "instant"
      : "smooth",
  });

  clearTimeout(highlight);
  located.value = id;
  highlight = setTimeout(() => {
    located.value = "";
  }, 1800);
}

function preserveBottom(): void {
  if (pinned())
    void nextTick(() => {
      if (!disposed) showLatest();
    });
}

watch(() => props.films, preserveBottom);
onScopeDispose(() => {
  disposed = true;
  clearTimeout(highlight);
  emit("date", "");
});

defineExpose({ locate, preserveBottom, showLatest });
</script>
<template>
  <div class="history">
    <div
      ref="feed"
      role="log"
      tabindex="0"
      aria-label="Сообщения"
      class="chat-page__messages"
      @scroll.passive="scroll"
      @wheel.passive="stopFollowing"
      @touchstart.passive="
        stopFollowing();
        gestures.touchStart($event);
      "
      @touchmove.passive="gestures.touchMove"
      @touchend="gestures.touchEnd"
      @touchcancel="gestures.cancel"
    >
      <StateBlock
        v-if="chat.isMessagesError && !rows.length"
        v-bind="STATE_PRESETS.chatThreadError"
        :actions="[
          {
            label: 'Обновить',
            kind: 'primary',
            icon: 'ph:arrow-clockwise',
            onClick: retry,
          },
        ]"
      />
      <div v-else-if="chat.isMessagesLoading && !rows.length" class="skeleton">
        <SkeletonBar
          v-for="i in 6"
          :key="i"
          :width="i % 2 ? '51%' : '63%'"
          height="42px"
          radius="16px"
        />
      </div>
      <StateBlock
        v-else-if="!rows.length"
        v-bind="STATE_PRESETS.chatThreadEmpty"
        :actions="[
          {
            label: 'Выбрать фильм',
            kind: 'primary',
            onClick: () => emit('attach'),
          },
        ]"
      />
      <template v-else>
        <button
          v-if="chat.hasOlder"
          type="button"
          class="older"
          :disabled="chat.olderLoading"
          @click="earlier"
        >
          {{ chat.olderLoading ? "Загружаем…" : "Ранее" }}
        </button>
        <button
          v-if="chat.isMessagesError"
          type="button"
          class="older"
          @click="retry"
        >
          Не удалось обновить. Повторить
        </button>
        <template
          v-for="{ item, day, mine, joined, continued, time } in rows"
          :key="item.id"
        >
          <span v-if="day" class="day">{{ day }}</span>
          <div v-if="item.id === marker" class="unread">Новые сообщения</div>
          <article
            :data-chat-message="item.id"
            class="entry"
            :class="{
              mine,
              joined,
              continued,
              poll: item.pollMovieIds?.length,
              located: item.id === located,
            }"
            @contextmenu="gestures.context($event, item.id)"
          >
            <button
              v-if="item.replyTo"
              type="button"
              class="quote"
              @click="locate(item.replyTo.id)"
            >
              <b>{{ item.replyTo.senderId === owner ? "Вы" : peerName }}</b
              ><span>{{ previewText(item.replyTo.content) }}</span>
            </button>
            <ChatPoll
              v-if="item.pollMovieIds?.length"
              :item="item"
              :films="films"
              :me="owner"
              :peer="peer"
              :peer-name="peerName"
              :my-name="main.userData?.fullName"
              :peer-avatar="peerAvatar"
              :my-avatar="main.userData?.avatarThumbnailUrl"
              @open="emit('open', $event)"
            />
            <ChatMessageContent
              v-else
              :content="item.content"
              :sent="mine"
              :films="films"
              @open="emit('open', $event)"
            >
              <time v-if="!continued" class="meta" :datetime="item.createdAt"
                >{{ time
                }}<BaseIcon
                  v-if="mine"
                  :name="item.isRead ? 'ph:checks' : 'ph:check'"
                  :aria-label="item.isRead ? 'Прочитано' : 'Отправлено'"
                  :width="15"
                  :height="15"
              /></time>
            </ChatMessageContent>
            <div
              v-if="item.myReaction || item.peerReaction"
              class="reaction"
              @vue:before-mount="preserveBottom"
            >
              <button
                v-if="item.myReaction"
                type="button"
                aria-label="Убрать реакцию"
                @click="react(item, item.myReaction)"
              >
                {{ item.myReaction }}
              </button>
              <span
                v-if="item.peerReaction"
                :aria-label="'Реакция ' + peerName"
                >{{ item.peerReaction }}</span
              >
            </div>
            <button
              type="button"
              class="context"
              aria-label="Ответить или поставить реакцию"
              title="Ответить или поставить реакцию"
              @click="showMenu(item.id)"
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="1.75"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <path d="M10 5 2 12l8 7v-4c6 0 9 0 12 5-1-8-4-10-12-10z" />
              </svg>
            </button>
          </article>
        </template>
      </template>
    </div>
    <Transition name="jump"
      ><button
        v-if="pendingCount"
        type="button"
        class="jump"
        aria-label="Перейти к новым сообщениям"
        aria-live="polite"
        @click="showLatest"
      >
        <BaseIcon name="ph:arrow-down" :width="16" />{{
          pluralize(pendingCount, [
            "новое сообщение",
            "новых сообщения",
            "новых сообщений",
          ])
        }}
      </button></Transition
    >
  </div>
  <BaseModal v-model="menu" layout="form" hide-footer>
    <template #title>Сообщение</template>
    <template #body>
      <div v-if="chosen" class="actions">
        <p>{{ previewText(chosen.content) }}</p>
        <div>
          <button
            v-for="emoji in reactions"
            :key="emoji"
            type="button"
            :aria-pressed="chosen.myReaction === emoji"
            @click="react(chosen, emoji)"
          >
            {{ emoji }}
          </button>
        </div>
        <button type="button" @click="respond">Ответить</button>
      </div>
    </template>
  </BaseModal>
</template>
<style scoped lang="scss">
@use "@/styles/media" as *;
@use "@/styles/scrollbar" as *;
.history,
.chat-page__messages {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  position: relative;
}
.chat-page__messages {
  padding: 14px 20px 16px;
  gap: 12px;
  overflow: auto;
  overscroll-behavior: contain;
  overflow-anchor: none;
  touch-action: pan-y pinch-zoom;
  @include customScrollbar();
}
.chat-page__messages > * {
  flex: none;
}
.chat-page__messages > :first-child {
  margin-top: auto;
}
button {
  color: inherit;
  font: inherit;
  background: none;
  border: 0;
  cursor: pointer;
  padding: 0;
}
.older,
.day,
.unread {
  align-self: center;
  background: var(--fv-color-bg-primary);
  border-radius: 18px;
  padding: 4px 12px;
  color: var(--fv-color-text-secondary);
  font-weight: 500;
  font-size: 12px;
}
.older {
  color: var(--fv-color-link);
  padding: 9px 16px;
}
.unread {
  color: var(--mark);
  width: 100%;
  text-align: center;
}
.skeleton {
  display: grid;
  gap: 20px;
}
.skeleton > *:nth-child(even) {
  justify-self: end;
}
.entry {
  display: flex;
  position: relative;
  align-self: flex-start;
  align-items: flex-start;
  flex-direction: column;
  gap: 5px;
  max-width: min(86%, calc(100% - 38px));
  overflow-wrap: anywhere;
  -webkit-touch-callout: none;
}
.mine {
  align-self: flex-end;
  align-items: flex-end;
}
.poll {
  width: min(100%, 520px);
  max-width: 100%;
  align-self: center;
}
.context {
  position: absolute;
  top: 3px;
  left: calc(100% + 2px);
  width: 36px;
  height: 36px;
  display: grid;
  place-items: center;
  color: var(--fv-color-text-secondary);
  border-radius: 50%;
  touch-action: manipulation;
  transition: background 0.16s;
}
.context svg {
  width: 17px;
  height: 17px;
}
.mine .context {
  left: auto;
  right: calc(100% + 2px);
}
.poll .context {
  left: auto;
  top: 8px;
  right: 8px;
}
.context:hover,
.context:focus-visible {
  color: var(--mark);
  background: var(--fv-color-bg-primary);
}

.joined {
  margin-top: -8px;
}
.joined:not(.mine) :deep(.chat-bubble) {
  border-top-left-radius: 5px;
}
.joined.mine :deep(.chat-bubble) {
  border-top-right-radius: 5px;
}
.meta {
  float: right;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin: 3px 0 0 10px;
  color: var(--fv-color-text-secondary);
  font-size: 11px;
  line-height: 19px;
}
.meta :deep(svg) {
  color: var(--mark);
}
.entry > .meta {
  float: none;
  margin: 0;
  padding: 2px 8px;
  border-radius: 12px;
  background: var(--fv-color-bg-primary);
}
.quote {
  display: grid;
  border-radius: 10px;
  background: var(--fv-color-bg-primary);
  border-left: 3px solid var(--fv-color-brand);
  text-align: left;
  padding: 7px 12px;
  font-size: 13px;
  width: min(280px, 100%);
  box-sizing: border-box;
}
.quote b {
  color: var(--mark);
}
.quote span,
.actions p {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--fv-color-text-secondary);
}
.reaction {
  background: var(--fv-color-bg-primary);
  border-radius: 18px;
  display: flex;
  align-items: center;
  padding: 1px 5px;
  box-shadow: var(--fv-shadow-low);
  margin: -9px 10px 0;
  z-index: 1;
  animation: pop 0.22s;
}
.reaction > * {
  padding: 3px 5px;
}
.located {
  outline: 2px solid var(--fv-color-brand);
  outline-offset: 3px;
  border-radius: 16px;
}
.jump {
  display: flex;
  align-items: center;
  gap: 6px;
  position: absolute;
  bottom: 12px;
  align-self: center;
  background: var(--fv-color-bg-primary);
  border-radius: 24px;
  padding: 10px 16px;
  font-weight: 500;
  font-size: 14px;
  box-shadow: var(--fv-shadow-middle);
  max-width: 94%;
  z-index: 3;
}
.jump :deep(svg) {
  color: var(--mark);
}
.jump-enter-active,
.jump-leave-active {
  transition: opacity 0.15s, transform 0.2s var(--fv-ease);
}
.jump-enter-from,
.jump-leave-to {
  opacity: 0;
  transform: translateY(10px);
}
.actions > div {
  display: flex;
  justify-content: space-between;
  margin-block: 12px;
}
.actions p {
  font-size: 14px;
  text-align: left;
}
.actions button {
  height: 44px;
  background: var(--fv-color-bg-secondary);
  width: 100%;
  border-radius: 14px;
  font-weight: 500;
}
.actions div button {
  background: transparent;
  font-size: 23px;
  border-radius: 24px;
  min-width: 0;
}
.actions button:hover,
.actions button[aria-pressed="true"] {
  background: var(--fv-color-bg-hover);
}
@keyframes pop {
  from {
    transform: scale(0.7);
  }
}
@include mediaMax($tablet) {
  .chat-page__messages {
    padding: 10px 12px 16px;
    gap: 11px;
  }
  .entry:not(.poll) {
    max-width: calc(100% - 38px);
  }
  .entry :deep(.chat-bubble) {
    user-select: none;
  }
  .poll .context {
    right: 6px;
    top: 9px;
  }
}
@include mediaReducedMotion {
  .reaction {
    animation: none;
  }
  .jump-enter-active,
  .jump-leave-active,
  .context {
    transition: none;
  }
}
</style>
