<script setup lang="ts">
import { computed } from "vue";
import { RouterLink } from "vue-router";
import MoviePoster from "@/components/MoviePoster/MoviePoster.vue";
import BaseIcon from "@/components/BaseIcon/BaseIcon.vue";
import { type ChatFilm, chatFilmId } from "@/components/Chat/chat-model";
import { formatAverageRating, formatYear } from "@/utils";
import { GenreLabels } from "@/components/Genres/constants/genres.constants";

const props = defineProps<{
  url: string;
  title: string;
  films?: Map<string, ChatFilm>;
}>();
const emit = defineEmits<{ open: [id: string] }>();
const id = computed(() => chatFilmId(props.url));
const film = computed(() =>
  id.value ? props.films?.get(id.value) : undefined
);
const genre = computed(() => film.value?.genres?.[0]);
const rating = computed(() =>
  formatAverageRating(film.value?.averageRating)?.replace(".", ",")
);
</script>
<template>
  <button
    v-if="film"
    class="chat-movie-card"
    type="button"
    @click="emit('open', film.id)"
  >
    <MoviePoster
      class="poster"
      :src="film.poster?.url"
      :seed="film.id"
      :title="film.title"
    />
    <span v-if="rating" class="rating"
      ><BaseIcon name="ph:star-fill" :width="14" :height="14" />{{
        rating
      }}</span
    >
    <span v-if="film.entry" class="owned"
      ><BaseIcon name="ph:check-bold" :width="14" :height="14" />У меня</span
    >
    <span class="copy"
      ><b>{{ film.title }}</b
      ><small
        >{{ film.isSerial ? "Сериал" : "Фильм" }}
        {{ film.publishDate ? formatYear(film.publishDate) : ""
        }}<span v-if="genre" class="genre">{{
          GenreLabels[genre] ?? genre
        }}</span></small
      ></span
    >
    <span class="go"><BaseIcon name="ph:arrow-right" /></span>
  </button>
  <RouterLink
    v-else-if="id"
    class="fallback"
    :to="{ name: 'detail', params: { id } }"
    >{{ title }}</RouterLink
  >
  <a
    v-else
    :href="url"
    target="_blank"
    rel="noopener noreferrer"
    class="fallback"
    >{{ title }}</a
  >
</template>
<style scoped lang="scss">
@use "@/styles/media" as *;
.chat-movie-card {
  max-width: 100%;
  width: 365px;
  min-height: 160px;
  position: relative;
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 8px;
  isolation: isolate;
  overflow: hidden;
  padding: 15px;
  background: #282c32;
  color: white;
  text-align: left;
  border: none;
  border-radius: 17px;
  cursor: pointer;
  font: inherit;
  box-shadow: 0 4px 14px #19191918;
}
.rating {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  position: absolute;
  left: 12px;
  top: 12px;
  background: #17171bba;
  padding: 5px 8px;
  border-radius: 10px;
  font-size: 13px;
}
.rating :deep(svg) {
  color: #ffce55;
}
.genre {
  margin-left: 10px;
}
.poster,
.chat-movie-card:after {
  position: absolute;
  inset: 0;
  z-index: -1;
  width: 100%;
  height: 100%;
}
.poster {
  transition: transform 0.32s var(--fv-ease);
}
.poster :deep(img) {
  object-position: center 36%;
}
.chat-movie-card:hover .poster {
  transform: scale(1.055);
}
.chat-movie-card:after {
  content: "";
  background: linear-gradient(transparent 25%, #080509ed);
}
.owned,
.go {
  display: flex;
  align-items: center;
  justify-content: center;
  flex: none;
}
.owned {
  position: absolute;
  top: 12px;
  right: 12px;
  color: #212129;
  background: white;
  border-radius: 18px;
  font-size: 12px;
  font-weight: 500;
  gap: 4px;
  padding: 5px 8px;
}
.owned :deep(svg) {
  color: #18824b;
}
.go {
  width: 34px;
  height: 34px;
  border-radius: 50%;
  background: #fff3;
  backdrop-filter: blur(8px);
}
.copy {
  margin-top: 42px;
  overflow-wrap: anywhere;
  min-width: 0;
}
b {
  display: block;
  font: 500 19px/1.16 var(--fv-font-display);
  margin-bottom: 5px;
}
.fallback {
  display: block;
  background: var(--fv-color-bg-primary);
  color: var(--fv-color-link);
  border-radius: 16px;
  padding: 12px;
  overflow-wrap: anywhere;
}
@include mediaMax($tablet) {
  .chat-movie-card {
    min-height: 142px;
  }
  b {
    font-size: 17px;
  }
}
@include mediaReducedMotion {
  .poster {
    transition: none;
  }
}
</style>
