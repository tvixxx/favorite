<script setup lang="ts">
import { ref, watch, computed } from "vue";
import { useRouter } from "vue-router";
import type { Actor } from "@/stores/actors/actorsStore";
import type { MovieApiResponse } from "@/stores/movies/types";
import { movieCardTitle, movieCardMeta, PLURAL, pluralize } from "@/utils";
import api from "@/services/api";
import ActorFace from "./ActorFace.vue";
import MovieCard from "@/components/MovieCard/MovieCard.vue";
import BaseIcon from "@/components/BaseIcon/BaseIcon.vue";
import PosterGridSkeleton from "@/components/Skeleton/PosterGridSkeleton.vue";

const props = defineProps<{
  actor: Actor;
  noPhotos: boolean;
  canEdit: boolean;
  busy: boolean;
}>();

defineEmits<{ favorite: [actor: Actor]; edit: [actor: Actor] }>();

const router = useRouter();
const movies = ref<MovieApiResponse[]>([]);
const loading = ref(false);
const error = ref(false);
const retry = ref(0);
const total = ref(0);
const subtitle = computed(() =>
  pluralize(props.actor.moviesCount ?? total.value, PLURAL.title)
);

watch(
  [() => props.actor.id, retry],
  async ([id], _, cleanup) => {
    const controller = new AbortController();

    cleanup(() => controller.abort());
    loading.value = true;
    error.value = false;
    movies.value = [];
    total.value = 0;
    try {
      const { data } = await api.get<{
        items: MovieApiResponse[];
        total: number;
      }>("/movies/page", {
        signal: controller.signal,
        params: { actorIds: id, limit: 8, offset: 0 },
      });

      if (controller.signal.aborted) return;
      movies.value = data.items;
      total.value = data.total;
    } catch {
      if (!controller.signal.aborted) error.value = true;
    } finally {
      if (!controller.signal.aborted) loading.value = false;
    }
  },
  { immediate: true }
);

function show(movie: MovieApiResponse, add = false): void {
  void router.push({
    name: "detail",
    params: { id: movie.id },
    query: { libActor: props.actor.id, ...(add ? { openLists: "1" } : {}) },
  });
}
</script>
<template>
  <article class="profile">
    <div class="bio">
      <ActorFace :actor="actor" :no-photos="noPhotos" large />
      <div>
        <small v-if="actor.moviesCount != null || !loading"
          >{{ subtitle }} в каталоге</small
        >
        <h2 :title="actor.name">{{ actor.name }}</h2>
        <p
          :title="actor.originalName"
          v-if="actor.originalName && actor.originalName !== actor.name"
        >
          {{ actor.originalName }}
        </p>
        <div class="actions">
          <button
            type="button"
            class="heart"
            :disabled="busy"
            :aria-pressed="!!actor.isFavorite"
            :aria-label="
              actor.isFavorite
                ? 'Убрать из избранных актёров'
                : 'Добавить в избранные актёры'
            "
            @click="$emit('favorite', actor)"
          >
            <BaseIcon :name="actor.isFavorite ? 'ph:heart-fill' : 'ph:heart'" />
          </button>
          <button
            v-if="canEdit"
            type="button"
            :aria-label="'Изменить имя и фото: ' + actor.name"
            @click="$emit('edit', actor)"
          >
            <BaseIcon name="ph:pencil-simple" />
          </button>
        </div>
      </div>
    </div>
    <div class="heading">
      <h3>Фильмография</h3>
      <RouterLink :to="'/library/actors/' + actor.id"
        >В каталог <BaseIcon name="ph:arrow-up-right" :width="16" :height="16"
      /></RouterLink>
    </div>
    <PosterGridSkeleton v-if="loading" :count="4" :min-width="134" />
    <p v-else-if="error" role="alert">
      Не удалось загрузить фильмографию.
      <button class="retry" @click="retry++">Повторить</button>
    </p>
    <p v-else-if="!movies.length">
      В каталоге пока нет произведений с этим актёром.
    </p>
    <div v-else class="works">
      <div v-for="(movie, index) in movies" :key="movie.id" class="work">
        <MovieCard
          :movie-id="movie.id"
          :poster-src="movie.poster?.thumbnailUrl || movie.poster?.url || ''"
          :priority="index === 0"
          :title="movieCardTitle(movie)"
          :meta="movieCardMeta(movie)"
          @open="show(movie)"
        />
        <button
          v-if="movie.inCollection"
          type="button"
          class="to-list"
          :aria-label="'Добавить «' + movie.title + '» в список'"
          @click="show(movie, true)"
        >
          <BaseIcon name="ph:list-plus" />
        </button>
      </div>
    </div>
    <RouterLink
      v-if="total > movies.length"
      class="all"
      :to="'/library/actors/' + actor.id"
      >Показать всю фильмографию</RouterLink
    >
  </article>
</template>
<style scoped lang="scss">
@use "@/styles/media" as *;
.profile {
  min-width: 0;
  overflow-wrap: anywhere;

  &:has(> .works) {
    padding-bottom: var(--fv-modal-bottom-padding, 0);
  }
}
.bio,
.actions,
.heading,
.heading a {
  display: flex;
  align-items: center;
}
.bio {
  gap: clamp(12px, 2vw, 24px);
  padding-bottom: 24px;
  margin-bottom: 26px;
  border-bottom: 1px solid var(--fv-color-border);
}
.actions {
  gap: 10px;
  margin-top: 16px;
}
.bio > div {
  min-width: 0;
}
.bio h2,
.bio p {
  display: -webkit-box;
  overflow: hidden;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}
.bio h2 {
  margin: 8px 0 0;
  font: 500 clamp(20px, 2.4vw, 30px) / 1.16 var(--fv-font-display);
}
.bio p {
  margin: 6px 0 0;
  color: var(--fv-color-text-secondary);
  font-size: 16px;
}
.bio small {
  color: var(--fv-color-text-tertiary);
  font-weight: 500;
  letter-spacing: 0.04em;
}
.actions button,
.to-list {
  display: grid;
  place-items: center;
  width: 42px;
  height: 42px;
  background: var(--fv-color-bg-primary);
  border-radius: 50%;
  cursor: pointer;
  color: inherit;
  border: 1px solid var(--fv-color-border);
}
.heart[aria-pressed="true"] {
  color: var(--fv-color-brand);
}
.heading {
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 16px;
}
.heading h3 {
  font: 500 20px/1.2 var(--fv-font-display);
  margin: 0;
}
.heading a,
.all,
.retry {
  gap: 5px;
  font-weight: 500;
  color: var(--fv-color-accent);
  background: transparent;
  border: 0;
  cursor: pointer;
}
.all {
  display: inline-block;
  margin-top: 24px;
}
.works {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 20px 16px;
}
.work {
  position: relative;
  min-width: 0;
}
.to-list {
  position: absolute;
  top: 8px;
  right: 8px;
  background: #141414c9;
  backdrop-filter: blur(10px);
  color: white;
  border: 0;
  width: 36px;
  height: 36px;
}
@include mediaMax(1050px) {
  .works {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}
@include mediaMax(900px) {
  .works {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
