import {
  computed,
  reactive,
  shallowRef,
  watch,
  onScopeDispose,
  type Ref,
} from "vue";
import { message } from "ant-design-vue";
import { useChatStore } from "@/stores";
import type { Message } from "@/stores/chat/chatStore";
import { useMainStore } from "@/state/state";
import type { MovieChip } from "@/utils/chatComposeExpand";

interface Draft {
  text: string;
  chips: MovieChip[];
  reply?: Message;
  sending: boolean;
  error: string;
}
function empty(): Draft {
  return { text: "", chips: [], sending: false, error: "" };
}

export function useChatDraft(peer: Ref<string | null>) {
  const chat = useChatStore();
  const main = useMainStore();
  const drafts = reactive(new Map<string, Draft>());
  const draft = computed(() => drafts.get(peer.value ?? "")!);
  const writing = shallowRef(false);
  let active = true;
  let idle: ReturnType<typeof setTimeout> | undefined;
  let blur: ReturnType<typeof setTimeout> | undefined;
  let lastTyped = 0;
  let sentTo: string | null = null;

  function stopTyping(): void {
    clearTimeout(idle);
    if (sentTo && chat.isConnected) chat.setTyping(sentTo, false);
    sentTo = null;
    lastTyped = 0;
  }

  function focus(inField: boolean): void {
    clearTimeout(blur);
    if (inField) writing.value = true;
    else {
      stopTyping();
      blur = setTimeout(() => {
        writing.value = false;
      }, 140);
    }
  }

  function update(text: string): void {
    draft.value.text = text;
    draft.value.error = "";
    if (!peer.value || !text.trim() || !chat.isConnected) {
      stopTyping();

      return;
    }

    if (Date.now() - lastTyped >= 1600) {
      sentTo = peer.value;
      chat.setTyping(sentTo, true);
      lastTyped = Date.now();
    }

    clearTimeout(idle);
    idle = setTimeout(stopTyping, 2100);
  }

  watch(
    [peer, () => main.sessionRevision],
    ([next, revision], previous) => {
      stopTyping();
      writing.value = false;
      if (previous && revision !== previous[1]) drafts.clear();

      const key = next ?? "";

      if (!drafts.has(key)) drafts.set(key, empty());
    },
    { immediate: true, flush: "sync" }
  );

  onScopeDispose(() => {
    active = false;
    stopTyping();
    clearTimeout(blur);
    drafts.clear();
  });

  async function send(wire: string, pollMovieIds?: string[]): Promise<boolean> {
    const content = wire.trim();
    const recipient = peer.value;
    const item = draft.value;

    if (!recipient || !content || item.sending) return false;

    const revision = main.sessionRevision;
    const text = item.text;
    const reply = pollMovieIds ? undefined : item.reply;

    item.sending = true;
    item.error = "";
    stopTyping();
    try {
      if (pollMovieIds)
        await chat.sendMessage(recipient, content, { pollMovieIds });
      else if (reply)
        await chat.sendMessage(recipient, content, { replyToId: reply.id });
      else await chat.sendMessage(recipient, content);
      if (!active || revision !== main.sessionRevision) return false;
      if (!pollMovieIds && item.text === text && reply === item.reply) {
        item.text = "";
        item.reply = undefined;
        item.chips = [];
      }

      return peer.value === recipient;
    } catch {
      if (active && revision === main.sessionRevision) {
        if (pollMovieIds)
          message.error(
            "Не удалось отправить подборку. Проверьте соединение и коллекцию."
          );
        else item.error = "Нет подтверждения отправки. Проверьте историю.";
      }

      return false;
    } finally {
      item.sending = false;
    }
  }

  return { draft, writing, focus, update, send };
}
