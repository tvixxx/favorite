<script setup lang="ts">
import { computed, shallowRef } from "vue";
import type { ChatFilm } from "./chat-model";
import BaseIcon from "@/components/BaseIcon/BaseIcon.vue";
import MoviePoster from "@/components/MoviePoster/MoviePoster.vue";
import SkeletonBar from "@/components/Skeleton/SkeletonBar.vue";
import { formatYear } from "@/utils";

const props = defineProps<{
  films: ChatFilm[];
  loading: boolean;
  failed: boolean;
  sheet?: boolean;
}>();
const emit = defineEmits<{
  open: [id: string];
  retry: [];
  attach: [];
  fold: [];
}>();
const filters = ["Все", "У меня", "Не добавлены"];
const filter = shallowRef(0);
const firstOld = shallowRef(false);
const visible = computed(() => {
  const rows = props.films.filter(
    (f) => !filter.value || !!f.entry === (filter.value === 1)
  );

  return firstOld.value ? rows.reverse() : rows;
});
</script>
<template>
  <div class="shelf-content" :class="{ sheet }">
    <div v-if="!sheet" class="heading">
      <h2>Фильмы в чате</h2>
      <span>{{ films.length }}</span>
      <button
        type="button"
        class="fold"
        aria-label="Свернуть полку"
        @click="emit('fold')"
      >
        <BaseIcon name="ph:caret-right" :width="18" :height="18" />
      </button>
    </div>
    <div v-if="failed" class="empty">
      <BaseIcon name="ph:cloud-warning" /><b>Полка не загрузилась</b
      ><button type="button" @click="emit('retry')">Обновить</button>
    </div>
    <div
      v-else-if="loading && !films.length"
      class="grid"
      aria-label="Загрузка фильмов"
    >
      <SkeletonBar v-for="i in 4" :key="i" aspect="2/3" radius="12px" />
    </div>
    <div v-else-if="!films.length" class="empty">
      <span><BaseIcon name="ph:film-slate" :width="32" :height="32" /></span
      ><b>Первая рекомендация</b>
      <p>Здесь появятся фильмы из переписки.</p>
      <button type="button" @click="emit('attach')">Выбрать фильм</button>
    </div>
    <template v-else>
      <div class="filters" role="group" aria-label="Фильтр фильмов">
        <button
          v-for="(label, i) in filters"
          :key="label"
          type="button"
          :aria-pressed="filter === i"
          @click="filter = i"
        >
          {{ label }}
        </button>
      </div>
      <button type="button" class="sort" @click="firstOld = !firstOld">
        <BaseIcon
          name="ph:arrow-down"
          :class="{ up: firstOld }"
          :width="16"
          :height="16"
        />{{ firstOld ? "Сначала старые" : "Сначала новые" }}
      </button>
      <div v-if="visible.length" class="grid">
        <button
          v-for="film in visible"
          :key="film.id"
          type="button"
          class="tile"
          @click="emit('open', film.id)"
        >
          <span class="cover">
            <MoviePoster
              :title="film.title"
              :seed="film.id"
              :src="film.poster?.thumbnailUrl || film.poster?.url"
              thumbnail
            />
            <span v-if="film.entry" class="owned"
              ><BaseIcon name="ph:check-bold" :width="13" :height="13" />У
              меня</span
            >
          </span>
          <b>{{ film.title }}</b>
          <small
            >{{ film.publishDate ? formatYear(film.publishDate) : ""
            }}<span v-if="film.entry?.personalRate"
              ><BaseIcon name="ph:star-fill" :width="13" :height="13" />{{
                film.entry.personalRate
              }}</span
            ></small
          >
        </button>
      </div>
      <div v-else class="empty">
        <b>{{
          filter === 1 ? "Пока нет в коллекции" : "Всё уже в коллекции"
        }}</b
        ><button type="button" @click="filter = 0">Показать все</button>
      </div>
    </template>
  </div>
</template>
<style scoped lang="scss">
@use "@/styles/media" as *;
.shelf-content {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 248px;
  color: var(--fv-color-text-primary);
  text-align: left;
}
.heading,
.filters,
.sort,
.owned,
small,
small span {
  display: flex;
  align-items: center;
  gap: 6px;
}
.heading h2 {
  font: 500 17px/24px var(--fv-font-display);
  letter-spacing: -0.4px;
  margin: 0;
}
.heading span {
  font-size: 13px;
  border-radius: 10px;
  padding: 3px 8px;
  color: var(--fv-color-text-secondary);
  background: var(--fv-color-bg-secondary);
}
button {
  cursor: pointer;
  background: none;
  font: inherit;
  border: 0;
  padding: 0;
  color: inherit;
}
.fold {
  display: grid;
  place-items: center;
  margin-left: auto;
  width: 34px;
  height: 34px;
  border-radius: 12px;
  background: var(--fv-color-bg-secondary);
}
.filters {
  background: var(--fv-color-bg-secondary);
  border-radius: 12px;
  gap: 2px;
  padding: 3px;
}
.filters button {
  flex: auto;
  font-weight: 500;
  line-height: 16px;
  font-size: 12px;
  white-space: nowrap;
  border-radius: 9px;
  padding: 8px 4px;
  color: var(--fv-color-text-secondary);
}
.filters [aria-pressed="true"] {
  color: inherit;
  background: var(--fv-color-bg-primary);
  box-shadow: 0 1px 5px #15172814;
}
.sort {
  color: var(--fv-color-text-secondary);
  font-size: 13px;
  width: fit-content;
  padding: 4px 2px;
}
.up {
  transform: rotate(180deg);
}
.grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px 10px;
}
.tile {
  text-align: left;
  align-self: start;
  border-radius: 12px;
  font-size: 13px;
}
.cover {
  position: relative;
  display: block;
  width: 100%;
  aspect-ratio: 0.78;
  border-radius: 12px;
  overflow: hidden;
  transition: transform 0.18s var(--fv-ease);
}
.tile:hover .cover {
  transform: translateY(-3px);
}
.owned {
  position: absolute;
  bottom: 7px;
  left: 6px;
  font-size: 11px;
  background: white;
  color: #212129;
  border-radius: 16px;
  padding: 4px 6px;
  gap: 3px;
}
.owned :deep(svg) {
  color: #18824b;
}
.tile b {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  margin: 8px 0 2px;
  word-break: break-word;
  font-weight: 500;
  line-height: 17px;
}
small {
  font-size: 12px;
  line-height: 16px;
  color: var(--fv-color-text-secondary);
}
small span {
  color: var(--fv-color-text-primary);
  gap: 3px;
}
small :deep(svg) {
  color: #ed9d18;
}
.sheet {
  min-width: 0;
}
.sheet .cover {
  aspect-ratio: 2/3;
}
.empty {
  display: grid;
  justify-items: center;
  text-align: center;
  gap: 14px;
  padding-block: 22px;
}
.empty > span {
  display: grid;
  place-items: center;
  width: 65px;
  height: 65px;
  transform: rotate(-8deg);
  border-radius: 21px;
  background: var(--fv-color-bg-secondary);
  color: var(--fv-color-brand);
}
.empty p {
  margin: 0;
  color: var(--fv-color-text-secondary);
  font-size: 14px;
}
.empty button {
  color: white;
  background: var(--fv-color-brand-button);
  padding: 10px 14px;
  border-radius: 12px;
}
@include mediaReducedMotion {
  .cover {
    transition: none;
  }
}
</style>
