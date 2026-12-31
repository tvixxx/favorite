import { computed, shallowRef, watch, onScopeDispose, type Ref } from "vue";
import api from "@/services/api";
import { createAbortableRequestGuard } from "@/utils/requestGuard";
import type { Message } from "@/stores/chat/chatStore";
import type { ChatFilm } from "./chat-model";

export function useChatFilms(
  owner: Ref<string>,
  peer: Ref<string | null>,
  messages: Ref<Message[]>,
  connected: Ref<boolean>
) {
  const films = shallowRef<ChatFilm[]>([]);
  const loading = shallowRef(false);
  const failed = shallowRef(false);
  const guard = createAbortableRequestGuard();
  const byId = computed(
    () => new Map(films.value.map((film) => [film.id, film]))
  );
  const latest = computed(() => {
    const rows = messages.value;

    for (let i = rows.length - 1; i >= 0; i--) {
      const row = rows[i];

      if (row.pollMovieIds?.length || row.content.includes("/detail/"))
        return row.id;
    }

    return null;
  });

  async function reload(): Promise<void> {
    const valid = guard.begin();
    const id = peer.value;

    failed.value = false;
    loading.value = false;
    if (!id || !owner.value) return;
    loading.value = true;
    try {
      const { data } = await api.get<ChatFilm[]>(
        `/users/${owner.value}/messages/${encodeURIComponent(id)}/films`,
        { signal: guard.signal }
      );

      if (valid()) films.value = data;
    } catch {
      if (valid()) failed.value = true;
    } finally {
      if (valid()) loading.value = false;
    }
  }

  watch(
    [owner, peer],
    () => {
      films.value = [];
      void reload();
    },
    { immediate: true, flush: "sync" }
  );

  watch([latest, connected], ([movie, online], [previous, wasOnline]) => {
    if (
      (movie &&
        movie !== previous &&
        !films.value.some((film) => film.messageId === movie)) ||
      (online && !wasOnline)
    )
      void reload();
  });

  onScopeDispose(() => guard.invalidate());

  return { films, byId, loading, failed, reload };
}
