<script setup lang="ts">
import { computed, ref, shallowRef, onScopeDispose } from "vue";
import { message } from "ant-design-vue";
import { isAxiosError } from "axios";
import { useChatMovie } from "@/composable/useChatMovie";
import { useUserMoviesStore } from "@/stores/userMovies/userMoviesStore";
import {
  WatchStatus,
  type UserMovie,
} from "@/stores/movies/types/movies.types";
import { GenreLabels } from "@/components/Genres/constants/genres.constants";
import FilmPreviewDialog from "@/components/Catalog/FilmPreviewDialog.vue";
import CatalogPreviewHero from "@/components/Catalog/CatalogPreviewHero.vue";
import ConfirmDialog from "@/components/ConfirmDialog/ConfirmDialog.vue";
import BaseIcon from "@/components/BaseIcon/BaseIcon.vue";
import type { ChatFilm } from "./chat-model";

const props = defineProps<{ film: ChatFilm; owner: string }>();
const emit = defineEmits<{
  changed: [];
  share: [film: ChatFilm];
  locate: [id: string];
}>();
const open = defineModel<boolean>({ required: true });
const store = useUserMoviesStore();
const filmId = computed(() => props.film.id);
const movie = useChatMovie(filmId);
const confirmRemove = shallowRef(false);
const latestRating = shallowRef<number | null | undefined>();

const preview = computed(() => ({
  id: props.film.id,
  title: props.film.title,
  isSerial: props.film.isSerial,
  publishDate: props.film.publishDate,
  contentKind: movie.value?.contentKind,
  imageUrl: props.film.poster?.url || movie.value?.imageUrl,
  averageRating:
    latestRating.value === undefined
      ? props.film.averageRating
      : latestRating.value,
}));
const genre = computed(() => movie.value?.genres?.[0]);
const entry = ref<ChatFilm["entry"] | UserMovie>(props.film.entry);
const saving = shallowRef(false);
const completed = computed(
  () => entry.value?.watchStatus === WatchStatus.COMPLETED
);
let alive = true;

onScopeDispose(() => {
  alive = false;
});

async function remove(): Promise<void> {
  if (!open.value || !entry.value || !confirmRemove.value || saving.value)
    return;
  saving.value = true;
  try {
    await store.removeUserMovie(props.owner, props.film.id);
    if (!alive) return;
    entry.value = null;
    confirmRemove.value = false;
    emit("changed");
  } catch {
    if (alive) message.error("Не удалось удалить из коллекции");
  } finally {
    saving.value = false;
  }
}

async function save(
  action: "add" | "later" | "completed" | "rate",
  score?: number
): Promise<void> {
  if (saving.value || !open.value) return;
  saving.value = true;

  const { owner, film } = props;

  try {
    if (!entry.value) {
      try {
        entry.value = await store.addUserMovie(owner, film.id, {});
      } catch (error) {
        if (!isAxiosError(error) || error.response?.status !== 409) throw error;
        entry.value = await store.fetchUserMovieById(owner, film.id);
        if (!entry.value) throw error;
      }

      if (!alive) return;
      emit("changed");
    }

    if (action === "add") return;
    if (!entry.value?.updatedAt) throw new Error("Нет версии записи");

    let updated: UserMovie;

    if (action === "rate" && score) {
      updated = await store.rateUserMovie(owner, film.id, score, "");
    } else {
      const patch =
        action === "later"
          ? { seeLater: !entry.value.seeLater }
          : { watchStatus: WatchStatus.COMPLETED, seeLater: false };

      updated = await store.updateUserMovie(owner, film.id, {
        ...patch,
        expectedUpdatedAt: entry.value.updatedAt,
      });
    }

    if (alive) {
      if (action === "rate") latestRating.value = updated.movie.averageRating;
      entry.value = updated;
      emit("changed");
    }
  } catch {
    if (alive) {
      message.error("Не удалось сохранить. Обновите карточку и повторите.");
      emit("changed");
    }
  } finally {
    saving.value = false;
  }
}
</script>
<template>
  <FilmPreviewDialog v-model="open" compact :label="film.title">
    <template #default>
      <CatalogPreviewHero :movie="preview" compact />
      <div class="summary" :aria-busy="saving">
        <div class="meta">
          <span v-if="genre">{{ GenreLabels[genre] ?? genre }}</span>
          <RouterLink :to="{ name: 'detail', params: { id: film.id } }"
            >Подробнее</RouterLink
          >
        </div>
        <p v-if="movie?.description">{{ movie.description }}</p>
        <div v-if="entry" class="status">
          <span
            ><BaseIcon name="ph:check" :width="16" :height="16" />У меня</span
          >
          <button
            type="button"
            :aria-pressed="entry.seeLater"
            :disabled="saving"
            @click="save('later')"
          >
            Смотреть позже
          </button>
          <button
            type="button"
            :aria-pressed="completed"
            :disabled="saving || completed"
            @click="save('completed')"
          >
            Просмотрено
          </button>
        </div>
        <div class="scoreLabel">
          Моя оценка
          <b v-if="entry?.personalRate">{{ entry.personalRate }} / 10</b>
        </div>
        <small v-if="!entry">При оценке фильм добавится в коллекцию</small>
        <div class="scores" role="group" aria-label="Личная оценка">
          <button
            v-for="i in 10"
            :key="i"
            :aria-label="'Оценка ' + i + ' из 10'"
            type="button"
            :aria-pressed="entry?.personalRate === i"
            :disabled="saving"
            :class="{ active: i <= (entry?.personalRate ?? 0) }"
            @click="save('rate', i)"
          >
            <BaseIcon
              :name="
                i <= (entry?.personalRate ?? 0) ? 'ph:star-fill' : 'ph:star'
              "
              :width="22"
              :height="22"
            />
          </button>
        </div>
        <button
          class="locate"
          type="button"
          @click="emit('locate', film.messageId)"
        >
          <BaseIcon name="ph:chat-circle" />К сообщению
        </button>
      </div>
    </template>
    <template #footer>
      <div class="actions">
        <button
          v-if="!entry"
          type="button"
          :disabled="saving"
          @click="save('add')"
        >
          <BaseIcon :width="18" :height="18" name="ph:bookmarks-simple" />В
          коллекцию
        </button>
        <button
          v-else
          type="button"
          aria-label="Удалить из коллекции"
          :disabled="saving"
          @click="confirmRemove = true"
        >
          <BaseIcon :width="18" :height="18" name="ph:trash" />Из коллекции
        </button>
        <button type="button" class="share" @click="emit('share', film)">
          <BaseIcon :width="18" :height="18" name="ph:paper-plane-right" />В чат
        </button>
      </div>
    </template>
  </FilmPreviewDialog>
  <ConfirmDialog
    v-if="confirmRemove"
    v-model="confirmRemove"
    title="Удалить из коллекции?"
    :subject="film.title"
    description="Личная оценка и прогресс просмотра будут удалены. Произведение также исчезнет из всех ваших списков."
    :loading="saving"
    @confirm="remove"
  />
</template>
<style scoped lang="scss">
@use "@/styles/media" as *;

.meta {
  display: flex;
  align-items: center;
  gap: 14px;
  flex-wrap: wrap;
  justify-content: space-between;
  font-size: 14px;
  margin-bottom: 12px;
  a {
    color: var(--fv-color-link);
    text-decoration: underline;
    text-underline-offset: 3px;
  }
}
button,
.status span {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  cursor: pointer;
  padding: 0;
}
button:disabled {
  cursor: default;
}

.active,
.scores button:hover {
  color: var(--fv-color-warning);
}
.summary {
  padding: var(--preview-gap) var(--preview-pad) 0;
  font-size: 15px;
  text-align: left;
  overflow-wrap: anywhere;
}
p {
  margin: 0 0 14px;
  line-height: 1.45;
  display: -webkit-box;
  -webkit-line-clamp: 4;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.status,
.scores,
.scoreLabel,
.actions {
  display: flex;
  gap: 4px;
  align-items: center;
}
.status {
  background: var(--fv-color-bg-secondary);
  border-radius: 12px;
  padding: 3px;
  font-size: 13px;
  margin-bottom: 12px;
}
.status > * {
  flex: auto;
  min-width: 0;
  padding: 7px 3px;
  border-radius: 9px;
}
.status span {
  cursor: default;
}
.status span :deep(svg) {
  color: var(--fv-color-positive);
}
.status [aria-pressed="true"] {
  background: var(--fv-color-bg-primary);
  box-shadow: var(--fv-shadow-low);
}
.scoreLabel {
  justify-content: space-between;
  font-weight: 500;
}
small,
.scores {
  color: var(--fv-color-text-secondary);
}
.scores button {
  flex: 1;
  min-width: 0;
  height: 40px;
}
.locate {
  display: flex;
  color: var(--fv-color-link);
  font-size: 14px;
  padding: 8px;
  margin: 0 auto 10px;
}

.actions {
  width: 100%;
  gap: 10px;
}
.actions button {
  flex: 1;
  min-width: 0;
  background: var(--fv-color-bg-secondary);
  border-radius: 999px;
  min-height: var(--preview-action);
  font: 500 14px/20px var(--fv-font-ui);
  padding: 4px;
  svg {
    flex: none;
  }
}
.actions .share {
  background: var(--fv-color-brand-button);
  color: white;
}
button:focus-visible {
  outline: 2px solid var(--fv-color-accent);
  outline-offset: 2px;
}
@include mediaMax(410px) {
  .status {
    font-size: 12px;
    flex-wrap: wrap;
  }
  .summary {
    font-size: 14px;
  }
  .scores {
    gap: 1px;
  }
  .scores :deep(svg) {
    max-width: 100%;
  }
}
</style>
