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
import { formatAverageRating, formatYear } from "@/utils";
import BaseModal from "@/components/BaseModal/BaseModal.vue";
import ConfirmDialog from "@/components/ConfirmDialog/ConfirmDialog.vue";
import BaseIcon from "@/components/BaseIcon/BaseIcon.vue";
import MoviePoster from "@/components/MoviePoster/MoviePoster.vue";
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
const rating = computed(() =>
  formatAverageRating(
    latestRating.value === undefined
      ? props.film.averageRating
      : latestRating.value
  )?.replace(".", ",")
);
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
  <BaseModal v-model="open" headerless :aria-label="film.title" hide-footer>
    <template #cover>
      <div class="feature">
        <MoviePoster
          class="poster"
          :src="film.poster?.url"
          :seed="film.id"
          :title="film.title"
          priority
        />
        <span v-if="rating" class="rating"
          ><BaseIcon name="ph:star-fill" :width="15" :height="15" />{{
            rating
          }}</span
        >
        <button
          class="close"
          type="button"
          aria-label="Закрыть"
          @click="open = false"
        >
          <BaseIcon name="ph:x" />
        </button>
        <h2>{{ film.title }}</h2>
        <div class="meta">
          <span v-if="film.publishDate">{{ formatYear(film.publishDate) }}</span
          ><span v-if="genre">{{ GenreLabels[genre] ?? genre }}</span
          ><RouterLink :to="{ name: 'detail', params: { id: film.id } }"
            >Подробнее</RouterLink
          >
        </div>
      </div>
    </template>
    <template #body>
      <div class="summary" :aria-busy="saving">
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
            Хочу посмотреть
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
        <div class="actions">
          <button
            v-if="!entry"
            type="button"
            :disabled="saving"
            @click="save('add')"
          >
            <BaseIcon name="ph:bookmarks-simple" />В коллекцию
          </button>
          <button
            v-else
            type="button"
            aria-label="Удалить из коллекции"
            :disabled="saving"
            @click="confirmRemove = true"
          >
            <BaseIcon name="ph:trash" />Из коллекции
          </button>
          <button type="button" class="share" @click="emit('share', film)">
            <BaseIcon name="ph:paper-plane-right" />В чат
          </button>
        </div>
      </div>
    </template>
  </BaseModal>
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
.feature {
  background: #242730;
  color: white;
  padding: 22px;
  position: relative;
  isolation: isolate;
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  min-height: clamp(170px, 28dvh, 250px);
  box-sizing: border-box;
  overflow: hidden;
  flex: none;
}
.poster,
.feature:after {
  position: absolute;
  inset: 0;
  z-index: -1;
  width: 100%;
  height: 100%;
}
.feature:after {
  content: "";
  background: linear-gradient(transparent 15%, #060609ee);
}
h2 {
  font: 500 26px/1.1 var(--fv-font-display);
  color: white;
  margin: 45px 0 10px;
  overflow-wrap: anywhere;
}
.meta {
  display: flex;
  gap: 14px;
  flex-wrap: wrap;
  font-size: 14px;
}
.meta a {
  color: white;
  text-decoration: underline;
}
button,
.rating,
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
.close,
.rating {
  position: absolute;
  top: 14px;
  background: #17171b99;
  backdrop-filter: blur(8px);
}
.close {
  right: 14px;
  width: 40px;
  height: 40px;
  border-radius: 50%;
}
.rating {
  left: 14px;
  border-radius: 10px;
  padding: 5px 9px;
  cursor: default;
}
.rating :deep(svg),
.active,
.scores button:hover {
  color: #eda520;
}
.summary {
  padding: 18px 22px 22px;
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
  gap: 10px;
}
.actions button {
  flex: 1;
  background: var(--fv-color-bg-secondary);
  border-radius: 12px;
  min-height: 46px;
  font-weight: 500;
}
.actions .share {
  background: var(--fv-color-brand-button);
  color: white;
}
@include mediaMax($tablet) {
  .summary {
    padding: 16px 16px calc(18px + env(safe-area-inset-bottom));
  }
  .feature {
    min-height: clamp(145px, 24dvh, 210px);
    padding: 16px;
  }
}
@include mediaMaxHeight(480px) {
  .feature {
    min-height: 110px;
    padding: 12px;
  }
  h2 {
    font-size: 19px;
    margin: 36px 0 6px;
  }
  .summary {
    padding-block: 12px;
  }
}
@include mediaMax(410px) {
  .status {
    font-size: 12px;
  }
  .summary {
    font-size: 14px;
  }
  .scores {
    gap: 1px;
  }
  h2 {
    font-size: 22px;
  }
  .actions button {
    font-size: 13px;
  }
}
</style>
