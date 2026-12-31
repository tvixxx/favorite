<script setup lang="ts">
import { ref, shallowRef, watch } from "vue";
import api from "@/services/api";
import { mapUserMoviesFromApi } from "@/stores/movies/utils/map-movie";
import type {
  UserMovie,
  UserMovieApiResponse,
} from "@/stores/movies/types/movies.types";
import MoviePoster from "@/components/MoviePoster/MoviePoster.vue";
import BaseModal from "@/components/BaseModal/BaseModal.vue";
import BaseIcon from "@/components/BaseIcon/BaseIcon.vue";
import SkeletonBar from "@/components/Skeleton/SkeletonBar.vue";
import { formatYear } from "@/utils";

const open = defineModel<boolean>({ required: true });
const props = defineProps<{ owner: string; poll: boolean; sending: boolean }>();
const emit = defineEmits<{
  send: [ids: string[]];
  attach: [entry: UserMovie, origin: DOMRect | undefined];
}>();
const query = shallowRef("");
const rows = shallowRef<UserMovie[]>([]);
const chosen = ref<UserMovie[]>([]);
const failed = shallowRef(false);
const busy = shallowRef(false);
const page = shallowRef(0);
const retry = shallowRef(0);
const more = shallowRef(false);
const size = 15;

watch(
  open,
  (active) => {
    if (active) {
      chosen.value = [];
      query.value = "";
      page.value = 0;
      more.value = false;
    }
  },
  { flush: "sync" }
);

watch(query, () => {
  page.value = 0;
});

watch(
  [open, query, page, retry, () => props.owner],
  ([active, q, offset], _, cleanup) => {
    if (!active) return;

    const controller = new AbortController();

    busy.value = true;
    failed.value = false;
    if (offset === 0) rows.value = [];

    const timer = setTimeout(
      async () => {
        try {
          const { data } = await api.get<{
            items: UserMovieApiResponse[];
            total: number;
          }>(`/users/${props.owner}/movies/page`, {
            params: { q: q.trim() || undefined, limit: size, offset },
            signal: controller.signal,
          });

          if (controller.signal.aborted) return;

          const batch = mapUserMoviesFromApi(data.items);

          rows.value = offset ? [...rows.value, ...batch] : batch;
          more.value =
            batch.length === size &&
            (data.total === undefined || rows.value.length < data.total);
        } catch {
          if (!controller.signal.aborted) failed.value = true;
        } finally {
          if (!controller.signal.aborted) busy.value = false;
        }
      },
      q ? 240 : 0
    );

    cleanup(() => {
      clearTimeout(timer);
      controller.abort();
    });
  },
  { immediate: true }
);

function selected(id: string): boolean {
  return chosen.value.some((x) => x.movieId === id);
}

function pick(row: UserMovie, target: EventTarget | null): void {
  if (!props.poll) {
    emit(
      "attach",
      row,
      target instanceof HTMLElement
        ? target.querySelector(".poster")?.getBoundingClientRect()
        : undefined
    );

    return;
  }

  if (selected(row.movieId))
    chosen.value = chosen.value.filter((v) => v.movieId !== row.movieId);
  else if (chosen.value.length < 3) chosen.value.push(row);
}
</script>
<template>
  <BaseModal v-model="open" layout="form" :hide-footer="!poll">
    <template #title>{{ poll ? "Выбираем вместе" : "Из коллекции" }}</template>
    <template #body>
      <div class="picker">
        <p v-if="poll">
          Выберите два или три фильма. Голоса откроются, когда вы оба сделаете
          выбор.
        </p>
        <input
          v-model="query"
          type="search"
          aria-label="Поиск по коллекции"
          placeholder="Поиск по коллекции"
        />
        <div v-if="poll && chosen.length" class="selected">
          <button
            v-for="row in chosen"
            :key="row.movieId"
            type="button"
            :disabled="sending"
            @click="pick(row, null)"
          >
            {{ row.movie.title }}
            <BaseIcon name="ph:x" :width="14" :height="14" />
          </button>
        </div>
        <button
          v-for="row in rows"
          :key="row.movieId"
          type="button"
          class="choice"
          :aria-pressed="poll ? selected(row.movieId) : undefined"
          :disabled="
            sending || (poll && chosen.length === 3 && !selected(row.movieId))
          "
          @click="pick(row, $event.currentTarget)"
        >
          <MoviePoster
            class="poster"
            :title="row.movie.title"
            :seed="row.movieId"
            :src="row.movie.imageThumbnailUrl || row.movie.imageUrl"
            thumbnail
          />
          <span
            ><b>{{ row.movie.title }}</b
            ><small
              >{{ row.movie.isSerial ? "Сериал" : "Фильм" }}
              {{
                row.movie.publishDate ? formatYear(row.movie.publishDate) : ""
              }}</small
            ></span
          >
          <BaseIcon
            :name="selected(row.movieId) ? 'ph:check-circle-fill' : 'ph:plus'"
          />
        </button>
        <template v-if="busy"
          ><SkeletonBar v-for="n in 3" :key="n" height="58px"
        /></template>
        <button v-else-if="failed" type="button" @click="retry++">
          Повторить загрузку
        </button>
        <p v-else-if="!rows.length">
          {{
            query
              ? "В коллекции ничего не найдено"
              : "Сначала добавьте фильмы в коллекцию"
          }}
        </p>
        <button
          v-else-if="more"
          type="button"
          class="more"
          @click="page += size"
        >
          Показать ещё
        </button>
      </div>
    </template>
    <template #footer
      ><button
        type="button"
        class="submit"
        :disabled="sending || chosen.length < 2"
        @click="
          emit(
            'send',
            chosen.map((x) => x.movieId)
          )
        "
      >
        {{ sending ? "Отправляем…" : "Отправить подборку" }}
      </button></template
    >
  </BaseModal>
</template>
<style scoped lang="scss">
.picker {
  display: flex;
  flex-direction: column;
  gap: 7px;
  text-align: left;
}
p,
small {
  color: var(--fv-color-text-secondary);
  margin: 0 0 10px;
}
button,
input {
  color: inherit;
  font: inherit;
  border: 0;
  background: none;
  cursor: pointer;
}
input {
  cursor: text;
  padding: 12px 14px;
  font-size: 16px;
  border-radius: 12px;
  background: var(--fv-color-bg-secondary);
}
button:disabled {
  opacity: 0.5;
  cursor: default;
}
.choice,
.selected,
.selected button {
  display: flex;
  align-items: center;
  gap: 9px;
}
.selected {
  flex-wrap: wrap;
}
.selected button {
  border-radius: 8px;
  font-size: 13px;
  padding: 5px 8px;
  max-width: 100%;
  overflow-wrap: anywhere;
}
.choice {
  padding: 7px 10px;
  border-radius: 13px;
  text-align: left;
}
.choice:hover {
  background: var(--fv-color-bg-secondary);
}
.choice[aria-pressed="true"],
.selected button {
  background: color-mix(
    in srgb,
    var(--fv-color-brand) 10%,
    var(--fv-color-bg-primary)
  );
}
.choice span:not(.poster) {
  flex: 1;
  overflow-wrap: anywhere;
}
.choice b,
small {
  display: block;
}
small {
  margin: 4px 0 0;
}
.poster {
  width: 40px;
  height: 60px;
  border-radius: 7px;
  flex: none;
}
.more {
  color: var(--fv-color-link);
  padding: 10px;
}
.submit {
  background: var(--fv-color-brand-button);
  border-radius: 12px;
  color: white;
  width: 100%;
  padding: 12px;
  font-weight: 500;
}
</style>
