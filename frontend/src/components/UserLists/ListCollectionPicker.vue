<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { message } from "ant-design-vue";
import BaseIcon from "@/components/BaseIcon/BaseIcon.vue";
import MoviePoster from "@/components/MoviePoster/MoviePoster.vue";
import api from "@/services/api";
import { useUserListsStore } from "@/stores/userLists/userListsStore";
import type { Movie, UserMovieApiResponse } from "@/stores/movies/types";
import { mapMovieFromApi } from "@/stores/movies/utils/map-movie";
import { movieCardMeta, movieCardTitle } from "@/utils";

const props = defineProps<{
  userId: string;
  listId?: string;
  inline?: boolean;
  includedIds: string[];
}>();
const emit = defineEmits<{ select: [movie: Movie] }>();
const store = useUserListsStore();
const query = ref("");
const items = ref<Movie[]>([]);
const total = ref(0);
const loading = ref(false);
const failed = ref(false);
const saving = ref(false);
const added = ref<Movie | null>(null);
const results = computed(() => {
  const included = new Set(props.includedIds);

  return items.value.filter((m) => !included.has(m.id));
});
let request: AbortController | undefined;
let disposed = false;

async function load(more = false): Promise<void> {
  request?.abort();

  const controller = new AbortController();

  request = controller;
  loading.value = true;
  failed.value = false;
  try {
    const { data } = await api.get<{
      items: UserMovieApiResponse[];
      total: number;
    }>(`/users/${props.userId}/movies/page`, {
      signal: controller.signal,
      params: {
        q: query.value.trim() || undefined,
        view: "cards",
        excludeListId: props.listId,
        limit: 20,
        offset: more ? items.value.length : 0,
      },
    });

    if (controller.signal.aborted) return;

    const incoming = data.items.map((row) => mapMovieFromApi(row.movie));

    items.value = more
      ? [
          ...new Map(
            [...items.value, ...incoming].map((m) => [m.id, m])
          ).values(),
        ]
      : incoming;

    total.value = data.total;
  } catch {
    if (!controller.signal.aborted) failed.value = true;
  } finally {
    if (!controller.signal.aborted) loading.value = false;
  }
}

watch(
  query,
  (_q, previous, cleanup) => {
    request?.abort();
    items.value = [];
    failed.value = false;
    loading.value = true;
    if (previous === undefined) void load();
    else {
      const timer = setTimeout(() => void load(), 300);

      cleanup(() => clearTimeout(timer));
    }
  },
  { immediate: true }
);

onBeforeUnmount(() => {
  disposed = true;
  request?.abort();
});

async function add(movie: Movie): Promise<void> {
  if (saving.value || loading.value || props.includedIds.includes(movie.id))
    return;
  if (!props.listId) {
    emit("select", movie);

    return;
  }

  saving.value = true;
  try {
    await store.addMovieToList(props.userId, props.listId, movie.id);
    if (disposed) return;
    added.value = movie;
    items.value = items.value.filter((m) => m.id !== movie.id);
    total.value = Math.max(0, total.value - 1);
    if (!items.value.length && total.value) await load();
  } catch {
    if (!disposed)
      message.error(
        "Не удалось добавить произведение. Проверьте состав списка."
      );
  } finally {
    saving.value = false;
  }
}

async function undo(): Promise<void> {
  if (!props.listId || !added.value || saving.value) return;
  saving.value = true;
  try {
    await store.removeMovieFromList(props.userId, props.listId, added.value.id);
    if (disposed) return;
    added.value = null;
    await load();
  } catch {
    if (!disposed) message.error("Не удалось отменить добавление");
  } finally {
    saving.value = false;
  }
}
</script>
<template>
  <section
    class="list-picker"
    :class="{ 'list-picker--inline': inline }"
    aria-label="Добавить из коллекции"
  >
    <label class="list-picker__search">
      <BaseIcon name="ph:magnifying-glass" :width="18" :height="18" />
      <input
        v-model="query"
        type="search"
        aria-label="Поиск в моей коллекции"
        placeholder="Найти в моей коллекции"
        maxlength="200"
        :disabled="saving"
      />
    </label>
    <div v-if="added" class="list-picker__feedback">
      <div class="list-picker__notice" role="status">
        <span>«{{ added.title }}» в списке</span>
        <button
          type="button"
          aria-label="Отменить добавление"
          :disabled="saving || loading"
          @click="undo"
        >
          Отменить
        </button>
      </div>
    </div>
    <div class="list-picker__results" :aria-busy="loading">
      <div v-for="movie in results" :key="movie.id" class="list-picker__row">
        <MoviePoster
          class="list-picker__poster"
          :seed="movie.id"
          thumbnail
          :src="movie.imageThumbnailUrl || movie.imageUrl || ''"
          :title="movie.title"
          alt=""
        />
        <div class="list-picker__text">
          <strong>{{ movieCardTitle(movie) }}</strong
          ><small>{{ movieCardMeta(movie) }}</small>
        </div>
        <button
          type="button"
          :aria-label="(listId ? 'Добавить ' : 'Выбрать ') + movie.title"
          :disabled="saving || loading"
          @click="add(movie)"
        >
          <BaseIcon
            :name="listId ? 'ph:plus' : 'ph:caret-right'"
            :width="20"
            :height="20"
          />
        </button>
      </div>
      <p v-if="loading" role="status">Ищем в коллекции…</p>
      <p v-else-if="failed" role="alert">
        Не удалось загрузить коллекцию.
        <button type="button" @click="load(!!items.length)">Повторить</button>
      </p>
      <p v-else-if="!results.length">
        {{
          query.trim()
            ? "Нет совпадений среди доступных произведений."
            : listId
            ? "В коллекции больше нет произведений, которые можно добавить в этот список."
            : "В коллекции пока нет произведений."
        }}
      </p>
      <button
        v-if="!failed && !loading && items.length < total"
        type="button"
        :disabled="saving"
        @click="load(true)"
      >
        Показать ещё
      </button>
    </div>
  </section>
</template>
<style scoped lang="scss">
@use "@/styles/scrollbar" as *;

.list-picker {
  color: var(--fv-color-text-primary);

  &:has(.list-picker__row) {
    padding-bottom: var(--fv-modal-bottom-padding, 0);
  }

  button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border: 0;
    background: transparent;
    color: var(--fv-color-link);
    font: inherit;
    font-weight: 500;
    cursor: pointer;
    min-height: 44px;
    &:disabled {
      opacity: 0.55;
      cursor: wait;
    }
  }
  &__search,
  &__notice,
  &__row {
    display: flex;
    align-items: center;
    gap: 12px;
  }
  &__search {
    min-height: 46px;
    background: var(--fv-color-bg-secondary);
    padding: 0 12px;
    border-radius: var(--fv-radius-sm);
    &:focus-within {
      box-shadow: inset 0 0 0 2px var(--fv-color-accent);
    }
    input {
      border: 0;
      outline: none;
      flex: 1;
      min-width: 0;
      background: none;
      color: inherit;
      font: inherit;
    }
  }
  &__feedback {
    margin-top: 12px;
  }
  &:not(.list-picker--inline) &__feedback {
    position: sticky;
    top: 0;
    z-index: 1;
    background: var(--fv-color-bg-primary);
    box-shadow: 0 6px var(--fv-color-bg-primary);
  }
  &:has(.list-picker__results button:focus-visible) &__feedback {
    position: static;
  }
  &__notice {
    background: var(--fv-color-positive-soft);
    padding: 4px 12px;
    border-radius: var(--fv-radius-sm);
    span {
      overflow-wrap: anywhere;
      flex: 1;
    }
  }
  &__results {
    margin-top: 10px;

    p {
      margin: 18px 0;
      color: var(--fv-color-text-secondary);
    }
  }
  &--inline &__results {
    overflow-y: auto;
    overscroll-behavior: contain;
    max-height: min(45dvh, 440px);
    @include customScrollbar();
  }
  &__row {
    border-bottom: 1px solid var(--fv-color-border);
    padding: 10px 0;
    button {
      width: 44px;
      flex-shrink: 0;
      background: var(--fv-color-bg-active-soft);
      border-radius: var(--fv-radius-sm);
    }
  }
  &__poster {
    width: 42px;
    height: 63px;
    flex: none;
    border-radius: var(--fv-radius-sm);
    overflow: hidden;
  }
  &__text {
    flex: 1;
    min-width: 0;
    display: grid;
    gap: 3px;
    overflow-wrap: anywhere;
    small {
      color: var(--fv-color-text-secondary);
    }
  }
}
</style>
