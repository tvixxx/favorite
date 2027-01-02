<script setup lang="ts">
import { computed, ref, watch, useTemplateRef, nextTick } from "vue";
import BaseIcon from "@/components/BaseIcon/BaseIcon.vue";
import { contentTypeLabel } from "@/utils/content-kind";
import type { Preview } from "./import-document";

const props = defineProps<{
  preview: Preview;
  matches: Record<number, string>;
  changed: boolean;
  remaining: string;
}>();
const emit = defineEmits<{
  match: [row: number, movieId: string];
  edit: [row: number];
}>();
const root = useTemplateRef<HTMLElement>("root");
const filter = ref<"" | "ready" | "exists" | "error">(
  props.preview.errors ? "error" : ""
);
const counters = computed(
  () =>
    [
      { key: "ready", label: "Добавим", value: props.preview.ready },
      { key: "exists", label: "Уже есть", value: props.preview.existing },
      { key: "error", label: "Ошибки", value: props.preview.errors },
    ] as const
);
const pageSize = 20;
const page = ref(0);
const rows = computed(() =>
  filter.value
    ? props.preview.rows.filter((x) => x.status === filter.value)
    : props.preview.rows
);
const pageRows = computed(() =>
  rows.value.slice(page.value * pageSize, (page.value + 1) * pageSize)
);
const pageCount = computed(() => Math.ceil(rows.value.length / pageSize));
const description = computed(() => {
  if (props.changed) return "Выбор изменён. Проверьте файл ещё раз.";
  if (props.preview.errors)
    return props.preview.rows.every(
      (row) => row.status !== "error" || (row.candidates?.length ?? 0) > 1
    )
      ? "Уточните совпадения, чтобы продолжить."
      : "Ошибки блокируют импорт всей партии.";
  if (!props.preview.ready) return "Все записи уже есть в коллекции.";

  return "Проверка действует 10 минут.";
});

const watchLabels: Record<string, string> = {
  NOT_STARTED: "Не начато",
  WATCHING: "Смотрю",
  COMPLETED: "Просмотрено",
  DROPPED: "Брошено",
};

watch(filter, () => {
  page.value = 0;
});

async function turn(delta: number): Promise<void> {
  page.value += delta;
  await nextTick();
  root.value?.scrollIntoView?.({ block: "start" });
  root.value?.focus({ preventScroll: true });
}
</script>
<template>
  <section
    ref="root"
    class="review"
    tabindex="-1"
    aria-label="Результат проверки"
  >
    <h4 class="file-heading">Результат проверки</h4>
    <div role="group" aria-label="Статус записи" class="counts">
      <button
        v-for="counter in counters"
        :key="counter.key"
        type="button"
        :class="counter.key"
        :aria-pressed="filter === counter.key"
        :disabled="!counter.value"
        @click="filter = filter === counter.key ? '' : counter.key"
      >
        <strong>{{ counter.value }}</strong
        >{{ counter.label }}
      </button>
    </div>
    <div
      class="explanation"
      :class="{ warning: preview.errors && !changed }"
      :role="preview.errors ? 'alert' : 'status'"
    >
      <BaseIcon
        :name="preview.errors ? 'ph:warning-circle' : 'ph:check-circle'"
        :width="18"
        :height="18"
      />
      <span>{{ description }}</span>
      <span v-if="remaining" role="timer" class="time">{{ remaining }}</span>
    </div>
    <button v-if="filter" class="all" type="button" @click="filter = ''">
      <BaseIcon name="ph:list" :width="18" :height="18" />Показать все строки
    </button>
    <ol class="rows" aria-label="Записи файла">
      <li v-for="row in pageRows" :key="row.row" :value="row.row">
        <div class="line">
          <small>{{ row.row }}</small
          ><strong>{{ row.title }}</strong>
          <span class="tag" :class="row.status">{{
            row.status === "ready"
              ? "Будет добавлен"
              : row.status === "exists"
              ? "Уже есть"
              : (row.candidates?.length ?? 0) > 1
              ? "Совпадение"
              : "Ошибка"
          }}</span>
        </div>
        <p v-if="row.issue">{{ row.issue }}</p>
        <p v-else-if="row.status === 'exists'">
          Пропустим. Оценка, избранное и прогресс сохранятся.
        </p>
        <p v-else>
          {{ watchLabels[row.watchStatus] }} /
          {{ row.personalRate ? "Оценка " + row.personalRate : "Без оценки" }} /
          {{ row.isFavorite ? "В избранном" : "Без избранного" }}
        </p>
        <label
          v-if="row.candidates && row.candidates.length > 1"
          class="choice"
        >
          Карточка в каталоге
          <select
            :id="'collection-import-match-' + row.row"
            :value="matches[row.row] || ''"
            :aria-label="'Запись для строки ' + row.row"
            @change="
              emit('match', row.row, ($event.target as HTMLSelectElement).value)
            "
          >
            <option value="">Не выбрано</option>
            <option
              v-for="candidate in row.candidates"
              :key="candidate.id"
              :value="candidate.id"
            >
              {{ candidate.title }} — {{ candidate.year ?? "Год не указан" }},
              {{ contentTypeLabel(candidate) }}
            </option>
          </select>
          <BaseIcon name="ph:caret-down" :width="16" :height="16" />
        </label>
        <button
          v-else-if="row.status === 'error'"
          type="button"
          class="file-button"
          @click="emit('edit', row.row)"
        >
          <BaseIcon name="ph:pencil-simple" :width="18" :height="18" />Исправить
          в тексте
        </button>
      </li>
    </ol>
    <nav v-if="pageCount > 1" aria-label="Страницы проверки">
      <button
        type="button"
        class="file-button"
        aria-label="Предыдущая страница"
        :disabled="page === 0"
        @click="turn(-1)"
      >
        <BaseIcon name="ph:caret-left" />
      </button>
      {{ page + 1 }} / {{ pageCount }}
      <button
        type="button"
        class="file-button"
        aria-label="Следующая страница"
        :disabled="page + 1 >= pageCount"
        @click="turn(1)"
      >
        <BaseIcon name="ph:caret-right" />
      </button>
    </nav>
  </section>
</template>
<style scoped lang="scss">
@use "@/styles/media" as *;
.review,
.rows,
li {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 12px;
}
.review {
  outline: none;
}
.counts {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}
.counts button {
  flex-direction: column;
  gap: 4px;
  padding: 12px;
  border-radius: 16px;
  background: var(--fv-color-bg-secondary);
  color: var(--file-muted);
  font-size: 13px;
}
.counts strong {
  font: 700 22px/1.1 var(--fv-font-display);
  color: var(--fv-color-text-primary);
}
.counts .ready strong {
  color: var(--file-positive);
}
.counts button[aria-pressed="true"] {
  border-color: currentColor;
}
.counts .error[aria-pressed="true"],
.tag.error {
  background: var(--fv-color-negative-soft);
  color: var(--file-error);
}
.counts .error:enabled strong,
.warning {
  color: var(--file-error);
}
.counts button:disabled {
  opacity: 0.85;
}
.explanation,
.line,
nav {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 14px;
}
.time,
.tag {
  font: 500 12px/17px var(--fv-font-ui);
  padding: 4px 9px;
  border-radius: 18px;
  background: var(--fv-color-bg-secondary);
  white-space: nowrap;
  flex: none;
  margin-left: auto;
}
.time {
  background: var(--file-active);
  color: var(--file-link);
  font-variant-numeric: tabular-nums;
}
.all {
  justify-self: start;
  margin-block: -6px;
  padding: 4px;
  color: var(--file-link);
}
.rows {
  list-style: none;
  padding: 0;
  margin: 0;
  gap: 8px;
}
li {
  padding: 13px;
  border: 1px solid var(--fv-color-border);
  border-radius: 16px;
  gap: 7px;
  min-width: 0;
}
.line {
  align-items: baseline;
  flex-wrap: wrap;
}
.line strong {
  font-size: 15px;
  min-width: 0;
}
.line small,
p,
.choice {
  color: var(--file-muted);
  font-size: 13px;
  margin: 0;
}
.tag.ready {
  background: var(--fv-color-positive-soft);
  color: var(--file-positive);
}
.choice {
  display: grid;
  position: relative;
  gap: 4px;
  background: var(--fv-color-bg-secondary);
  border-radius: 13px;
  padding: 9px 36px 9px 13px;
}
.choice:focus-within {
  outline: 2px solid var(--fv-color-accent);
}
select {
  display: block;
  min-width: 0;
  width: 100%;
  height: 24px;
  padding: 0;
  cursor: pointer;
  appearance: none;
  border: 0;
  outline: none;
  color: var(--fv-color-text-primary);
  background: transparent;
  font: 500 16px/20px var(--fv-font-ui);
  text-overflow: ellipsis;
}
.choice :deep(svg) {
  position: absolute;
  right: 13px;
  bottom: 14px;
  pointer-events: none;
}
option {
  background: var(--fv-color-bg-primary);
  color: var(--fv-color-text-primary);
}
nav {
  justify-content: center;
}
nav button {
  width: var(--file-target);
}
@include mediaMax(380px) {
  .counts button {
    font-size: 12px;
    padding: 10px 6px;
  }
  .explanation {
    font-size: 13px;
  }
}
</style>
