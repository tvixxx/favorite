<script setup lang="ts">
import { computed, shallowRef, watch } from "vue";
import { type CollectionReport } from "@/services/collectionFiles";
import { formatInstant } from "@/utils/date.utils";
import { contentTypeLabel } from "@/utils/content-kind";
import { pluralize, PLURAL } from "@/utils/plural.utils";
import MoviePoster from "@/components/MoviePoster/MoviePoster.vue";
import StateBlock from "@/components/StateBlock/StateBlock.vue";
import SkeletonBar from "@/components/Skeleton/SkeletonBar.vue";

const props = defineProps<{
  data: Blob | CollectionReport | null | undefined;
  error: string;
  format: "json" | "csv" | "pdf";
  posters: boolean;
  completed: boolean;
  timezone: string;
}>();

defineEmits<{ retry: [] }>();

const text = shallowRef("");
const readError = shallowRef(false);
const limit = shallowRef(20);
const report = computed(() =>
  props.data && !(props.data instanceof Blob) ? props.data : null
);
const statuses: Record<string, string> = {
  NOT_STARTED: "Не начато",
  WATCHING: "Смотрю",
  COMPLETED: "Просмотрено",
  DROPPED: "Брошено",
};

watch(
  () => props.data,
  async (file, _, onCleanup) => {
    text.value = "";
    readError.value = false;
    limit.value = 20;
    if (!(file instanceof Blob)) return;

    let stale = false;

    onCleanup(() => {
      stale = true;
    });

    try {
      const result = await file.text();

      if (!stale) text.value = result;
    } catch {
      if (!stale) readError.value = true;
    }
  },
  { immediate: true }
);

function date(value: string | null): string {
  return value
    ? formatInstant(value, props.timezone, {
        day: "numeric",
        month: "long",
        year: "numeric",
      })
    : "Дата не указана";
}
</script>
<template>
  <section
    class="export-preview"
    aria-label="Предпросмотр файла"
    :aria-busy="!error && data === undefined"
  >
    <div class="caption">
      <h4 class="file-heading">Предпросмотр</h4>
      <small>{{ format.toUpperCase() }}</small>
    </div>
    <StateBlock
      v-if="error"
      compact
      role="alert"
      variant="error"
      icon="ph:cloud-warning"
      :title="error"
      :actions="[{ label: 'Повторить', onClick: () => $emit('retry') }]"
    />
    <StateBlock
      v-else-if="data === null"
      compact
      title="Нет произведений для выбранных условий."
    />
    <div v-else-if="report" class="paper">
      <h4>{{ completed ? "Просмотрено" : "Моя коллекция" }}</h4>
      <small
        >{{ pluralize(report.movies.length, PLURAL.title) }} /
        {{ date(report.exportedAt) }}</small
      >
      <article
        v-for="(movie, index) in report.movies.slice(0, limit)"
        :key="index"
      >
        <MoviePoster
          v-if="posters"
          :src="movie.posterUrl"
          :title="movie.title"
          class="cover"
        />
        <div>
          <strong>{{ movie.title }}</strong
          ><small
            >{{ movie.year ? movie.year + " / " : ""
            }}{{ contentTypeLabel(movie) }}</small
          >
          <small v-if="!completed">{{
            statuses[movie.watchStatus] ?? movie.watchStatus
          }}</small>
        </div>
        <div class="rating">
          <strong>{{
            movie.personalRate ? movie.personalRate + "/10" : "Без оценки"
          }}</strong
          ><small>{{ date(movie.completedAt) }}</small>
        </div>
      </article>
      <button
        v-if="report.movies.length > limit"
        type="button"
        class="file-button"
        @click="limit += 20"
      >
        Показать ещё
      </button>
    </div>
    <template v-else-if="text">
      <small>Версия 2 / {{ format.toUpperCase() }}</small>
      <pre tabindex="0" aria-label="Содержимое выгрузки">{{ text }}</pre>
    </template>
    <p v-else-if="readError" role="alert">
      Текст не удалось показать. Файл можно скачать.
    </p>
    <template v-else
      ><SkeletonBar
        v-for="n in 4"
        :key="n"
        width="100%"
        height="66px"
        radius="14px"
    /></template>
  </section>
</template>
<style scoped lang="scss">
@use "@/styles/media" as *;
@use "@/styles/scrollbar" as *;
.export-preview {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-content: start;
  gap: 14px;
  min-height: 100%;
}
.caption,
article {
  display: flex;
  align-items: center;
  gap: 12px;
}
.caption {
  justify-content: space-between;
}
.caption small {
  background: var(--fv-color-bg-primary);
  border-radius: 24px;
  padding: 4px 10px;
  font-weight: 500;
}
small {
  display: block;
  color: var(--file-muted);
  font-size: 13px;
}
pre,
.paper {
  border-radius: 14px;
  padding: 20px;
}
pre {
  height: clamp(200px, 60dvh, 680px);
  overflow: auto;
  background: var(--fv-color-bg-primary);
  color: var(--fv-color-text-primary);
  @include customScrollbar();
}
.paper {
  color: #1d2023;
  background: white;
  border: 1px solid #e2e5eb;
}
.paper h4 {
  font: 700 21px/1.26 var(--fv-font-ui);
  color: inherit;
  margin: 0;
}
.paper small {
  color: #58626d;
  font-size: 12px;
  margin: 3px 0;
}
.paper > small {
  margin-bottom: 20px;
}
article {
  align-items: flex-start;
  padding: 10px 0;
  font-size: 14px;
}
article > div {
  min-width: 0;
}
.rating {
  text-align: right;
  margin-left: auto;
  max-width: 34%;
  flex: none;
}
.cover {
  width: 48px;
  height: 72px;
  flex: none;
  border-radius: 3px;
}
.cover :deep(.movie-poster__caption) {
  display: none;
}
@include mediaMax(767.98px) {
  .paper,
  pre {
    padding: 13px;
  }
  .paper h4 {
    font-size: 19px;
  }
  article {
    font-size: 13px;
    gap: 8px;
  }
  .cover {
    width: 36px;
    height: 54px;
  }
}
</style>
