<script setup lang="ts">
import { computed, ref, useTemplateRef } from "vue";
import type { Actor, CastFilm } from "@/stores/actors/actorsStore";
import MoviePoster from "@/components/MoviePoster/MoviePoster.vue";
import BaseIcon from "@/components/BaseIcon/BaseIcon.vue";
import ActorFace from "./ActorFace.vue";
import { formatYear } from "@/utils";

const props = defineProps<{
  films: CastFilm[];
  noPhotos: boolean;
  pending: Set<string>;
}>();

defineEmits<{ select: [actor: Actor]; favorite: [actor: Actor] }>();

const selectedId = ref<string | null>(null);
const movie = computed(
  () => props.films.find((m) => m.id === selectedId.value) ?? props.films[0]
);
const strip = useTemplateRef<HTMLDivElement>("strip");
let selectedButton: HTMLButtonElement | null = null;

function selectFilm(id: string, event: MouseEvent): void {
  selectedId.value = id;
  if (event.currentTarget instanceof HTMLButtonElement) {
    selectedButton = event.currentTarget;
    revealSelection();
  }
}

// Инерция свайпа может продолжиться после выбора с клавиатуры.
function revealSelection(): void {
  selectedButton?.scrollIntoView({ block: "nearest", inline: "nearest" });
}

function releaseSelection(): void {
  selectedButton = null;
}

function slide(direction: number): void {
  const el = strip.value;

  releaseSelection();
  if (el) el.scrollBy({ left: direction * el.clientWidth * 0.85 });
}
</script>
<template>
  <div v-if="movie" class="cast-browser">
    <div class="cast-browser__feature">
      <div class="spotlight">
        <MoviePoster
          v-if="movie.poster?.url"
          class="spotlight__ambient"
          aria-hidden="true"
          :src="movie.poster.thumbnailUrl || movie.poster.url"
          :title="movie.title"
          :seed="movie.id"
          thumbnail
        />
        <RouterLink
          class="spotlight__poster"
          :to="'/detail/' + movie.id"
          :aria-label="'Открыть «' + movie.title + '»'"
        >
          <MoviePoster
            :src="movie.poster?.thumbnailUrl || movie.poster?.url"
            :seed="movie.id"
            :title="movie.title"
            thumbnail
            priority
          />
        </RouterLink>
        <div class="spotlight__text">
          <small>Из каталога</small>
          <h2 :title="movie.title">{{ movie.title }}</h2>
          <p>
            <span v-if="movie.publishDate">{{
              formatYear(movie.publishDate)
            }}</span
            >{{ movie.isSerial ? "Сериал" : "Фильм" }}
          </p>
          <RouterLink
            class="spotlight__action"
            :to="{
              name: 'detail',
              params: { id: movie.id },
              query: movie.inCollection ? { openLists: '1' } : {},
            }"
          >
            <BaseIcon
              :name="movie.inCollection ? 'ph:list-plus' : 'ph:film-slate'"
              :width="18"
              :height="18"
            />{{ movie.inCollection ? "В список" : "Открыть" }}
          </RouterLink>
        </div>
      </div>
      <section class="cast">
        <h3>
          В ролях <small>{{ movie.actors.length }}</small>
        </h3>
        <div :key="movie.id" class="cast__people">
          <div
            v-for="person in movie.actors"
            :key="person.id"
            class="cast__person"
          >
            <button
              class="cast__select"
              type="button"
              @click="$emit('select', person)"
            >
              <ActorFace :actor="person" :no-photos="noPhotos" />
              <span
                ><span :title="person.name">{{ person.name }}</span
                ><small
                  :title="person.originalName"
                  v-if="
                    person.originalName && person.originalName !== person.name
                  "
                  >{{ person.originalName }}</small
                ></span
              >
              <BaseIcon name="ph:caret-right" :width="16" :height="16" />
            </button>
            <button
              type="button"
              class="circle"
              :aria-label="
                (person.isFavorite
                  ? 'Убрать из избранных: '
                  : 'В избранные: ') + person.name
              "
              :aria-pressed="!!person.isFavorite"
              :disabled="pending.has(person.id)"
              @click="$emit('favorite', person)"
            >
              <BaseIcon
                :name="person.isFavorite ? 'ph:heart-fill' : 'ph:heart'"
              />
            </button>
          </div>
        </div>
      </section>
    </div>
    <div class="strip-heading">
      <h3>Выбрать фильм</h3>
      <div v-if="films.length > 1">
        <button
          class="circle"
          type="button"
          aria-label="Предыдущие фильмы"
          @click="slide(-1)"
        >
          <BaseIcon name="ph:caret-left" />
        </button>
        <button
          class="circle"
          type="button"
          aria-label="Следующие фильмы"
          @click="slide(1)"
        >
          <BaseIcon name="ph:caret-right" />
        </button>
      </div>
    </div>
    <div
      ref="strip"
      class="film-strip"
      @scrollend="revealSelection"
      @pointerdown="releaseSelection"
      @wheel.passive="releaseSelection"
      @keydown="releaseSelection"
      @focusout="releaseSelection"
    >
      <button
        v-for="item in films"
        :key="item.id"
        type="button"
        :aria-pressed="item.id === movie.id"
        @click="selectFilm(item.id, $event)"
      >
        <MoviePoster
          :title="item.title"
          :seed="item.id"
          :src="item.poster?.thumbnailUrl || item.poster?.url"
          class="film-strip__poster"
          thumbnail
        />
        <span>{{ item.title }}</span>
      </button>
    </div>
  </div>
</template>
<style scoped lang="scss">
@use "@/styles/media" as *;
@use "@/styles/scrollbar" as *;

.cast-browser {
  min-width: 0;
}
.cast-browser__feature {
  display: grid;
  grid-template-columns: minmax(0, 1.55fr) minmax(0, 1fr);
  gap: 28px;
}
.spotlight {
  position: relative;
  isolation: isolate;
  overflow: hidden;
  display: flex;
  align-items: center;
  gap: clamp(16px, 2.2vw, 32px);
  border: 1px solid #fff2;
  border-radius: 24px;
  padding: clamp(18px, 2.2vw, 32px);
  min-height: 320px;
  background: linear-gradient(120deg, #333d4b, #1a1b22);
  color: white;
}
.spotlight__ambient {
  position: absolute;
  inset: -12%;
  width: 124%;
  height: 124%;
  filter: blur(28px);
  opacity: 0.43;
  z-index: -2;
}
.spotlight:after {
  content: "";
  position: absolute;
  inset: 0;
  background: linear-gradient(110deg, #11121820, #151520c0);
  z-index: -1;
}
.spotlight__poster {
  width: 34%;
  flex-shrink: 0;
  display: block;
  aspect-ratio: 2/3;
  border-radius: 12px;
  box-shadow: 0 12px 40px #0006;
  overflow: hidden;
}
.spotlight__text {
  min-width: 0;
  overflow-wrap: anywhere;
}
.spotlight h2 {
  display: -webkit-box;
  overflow: hidden;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  color: white;
  font: 500 clamp(20px, 2.15vw, 30px) / 1.15 var(--fv-font-display);
  margin: 14px 0 10px;
}
.spotlight p {
  display: flex;
  gap: 12px;
  color: #fffd;
  margin-bottom: 22px;
}
.spotlight small {
  color: #fffd;
  text-transform: uppercase;
  letter-spacing: 0.07em;
  font-size: 12px;
}
.spotlight__action {
  text-decoration: none;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 42px;
  border-radius: 24px;
  color: white;
  background: #ffffff1a;
  border: 1px solid #ffffff40;
  padding: 0 16px;
  font-weight: 500;
}
.cast {
  align-self: center;
  min-width: 0;
}
.cast__people {
  max-height: 362px;
  overflow: auto;
  padding-right: 6px;
  @include customScrollbar();
}
h3 {
  font: 500 20px/1.26 var(--fv-font-display);
  margin: 0 0 12px;
}
h3 small {
  color: var(--fv-color-text-tertiary);
  font: 500 16px var(--fv-font-ui);
  margin-left: 7px;
}
.cast__person,
.cast__select,
.strip-heading,
.strip-heading > div {
  display: flex;
  align-items: center;
  gap: 14px;
}
.cast__person {
  padding: 10px 0;
  border-bottom: 1px solid var(--fv-color-border);
}
button {
  cursor: pointer;
  background: transparent;
  color: inherit;
  border: 0;
  padding: 0;
  font: 500 16px var(--fv-font-ui);
}
.cast__select {
  flex: 1;
  min-width: 0;
  text-align: left;
}
.cast__select > span:nth-child(2) {
  min-width: 0;
  overflow-wrap: anywhere;
  flex: 1;
}
.cast__select > span:nth-child(2) > * {
  display: block;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.cast__select small {
  display: block;
  color: var(--fv-color-text-secondary);
  font: 400 14px var(--fv-font-ui);
  margin-top: 5px;
}
.circle {
  width: 40px;
  height: 40px;
  flex-shrink: 0;
  border-radius: 50%;
  background: var(--fv-color-bg-primary);
  display: grid;
  place-items: center;
}
.circle[aria-pressed="true"] {
  color: var(--fv-color-brand);
}
.strip-heading {
  justify-content: space-between;
  margin: 28px 0 14px;
}
.strip-heading h3 {
  margin: 0;
}
.strip-heading > div {
  gap: 8px;
}
.film-strip {
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: calc((100% - 112px) / 8);
  gap: 16px;
  align-items: start;
  overflow: auto;
  padding: 5px 5px 15px;
  scroll-padding-inline: 5px;
  scroll-snap-type: x proximity;
  @include customScrollbar();
}
.film-strip button {
  scroll-snap-align: start;
  text-align: left;
  min-width: 0;
  font-size: 14px;
}
.film-strip__poster {
  width: 100%;
  height: auto;
  aspect-ratio: 2/3;
  border-radius: 10px;
  margin-bottom: 10px;
}
.film-strip button[aria-pressed="true"] .film-strip__poster {
  outline: 2px solid var(--fv-color-brand);
  outline-offset: 3px;
}
.film-strip button > span:last-child {
  display: -webkit-box;
  overflow: hidden;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow-wrap: anywhere;
}
@include mediaMax(980px) {
  .cast-browser__feature {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: 16px;
  }
  .film-strip {
    grid-auto-columns: calc((100% - 64px) / 5);
  }
  .spotlight {
    padding: 16px;
  }
}
@include mediaMax(767.98px) {
  .cast-browser__feature {
    display: block;
  }
  .spotlight {
    min-height: 0;
    margin-bottom: 22px;
  }
  .spotlight small {
    display: none;
  }
  .spotlight p {
    margin-bottom: 14px;
    font-size: 14px;
  }
  .spotlight h2 {
    margin-top: 0;
  }
  .cast__people {
    max-height: 310px;
  }
  .film-strip {
    grid-auto-columns: 29%;
    gap: 12px;
  }
  .strip-heading h3 {
    font-size: 17px;
  }
  .strip-heading > div {
    gap: 4px;
  }
  .spotlight__action {
    padding: 0 12px;
  }
}
</style>
