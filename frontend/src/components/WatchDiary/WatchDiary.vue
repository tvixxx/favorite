<script setup lang="ts">
import SectionHeading from "@/components/SectionHeading/SectionHeading.vue";
import {
  defineAsyncComponent,
  computed,
  onBeforeUnmount,
  ref,
  shallowRef,
  watch,
} from "vue";
import { useRouter } from "vue-router";
import {
  Button as AButton,
  Input as AInput,
  Pagination as APagination,
  message,
} from "ant-design-vue";
import { ADatePicker } from "@/components/DeferredDatePicker";
import dateLocale from "ant-design-vue/es/date-picker/locale/ru_RU";
import "dayjs/locale/ru";
import { useMainStore } from "@/state/state";
import { useDateTime } from "@/composable/useDateTime";
import { createRequestGuard } from "@/utils/requestGuard";
import { getApiResponseMessage } from "@/services/api";
import {
  createDiary,
  diaryMovies,
  listDiary,
  removeDiary,
  updateDiary,
} from "@/services/watch-diary-api";
import {
  diaryMonthRange,
  type DiaryEntry,
  type DiaryMovie,
  type DiaryStats,
  type DiaryValues,
} from "@/services/watch-diary";
import BaseIcon from "@/components/BaseIcon/BaseIcon.vue";
import ConfirmDialog from "@/components/ConfirmDialog/ConfirmDialog.vue";
import AppSpinner from "@/components/AppSpinner/AppSpinner.vue";
import DiaryList from "./DiaryList.vue";

const DiaryForm = defineAsyncComponent({
  loader: () => import("./DiaryForm.vue"),
  suspensible: false,
});

const props = defineProps<{
  compact?: boolean;
  movie?: DiaryMovie;
  movieIdFilter?: string;
}>();
const emit = defineEmits<{
  stats: [value: DiaryStats | null];
  collectionUpdated: [];
  clearFilter: [];
}>();
const main = useMainStore(),
  router = useRouter();
const { dateKey, timezone } = useDateTime();
const userId = computed(() => main.userData?.id ?? "");
const today = ref(dateKey(new Date()) ?? new Date().toISOString().slice(0, 10));
const period = ref<string | undefined>(
  props.compact || props.movieIdFilter ? undefined : today.value.slice(0, 7)
);
const search = ref(""),
  debouncedSearch = ref(""),
  rewatchFilter = ref<boolean>(),
  page = ref(1);
const summary = shallowRef<DiaryStats>();
const kinds = computed(() => {
  const stats = summary.value;

  return [
    { label: "Все записи", value: undefined, count: stats?.entries },
    {
      label: "Впервые",
      value: false,
      count: stats ? stats.entries - stats.rewatches : undefined,
    },
    { label: "Пересмотры", value: true, count: stats?.rewatches },
  ];
});

watch([period, debouncedSearch], () => {
  summary.value = undefined;
});

const items = ref<DiaryEntry[]>([]),
  total = ref(0),
  loading = ref(false),
  loadError = ref("");
const editor = shallowRef<{
  entry: DiaryEntry | null;
  duplicate: DiaryEntry | null;
} | null>(null);
const formOpen = computed({
  get: () => editor.value !== null,
  set: (open: boolean) => {
    if (!open) editor.value = null;
  },
});
const formEpoch = ref(0);
const editing = computed(() => editor.value?.entry ?? null);
const duplicate = computed(() => editor.value?.duplicate ?? null);
const mutation = shallowRef<"save" | "remove" | null>(null);
const saving = computed(() => mutation.value !== null);
const movies = ref<DiaryMovie[]>([]),
  moviesLoading = ref(false),
  formError = ref("");
const removal = ref<DiaryEntry | null>(null);
const deleteOpen = computed({
  get: () => removal.value !== null,
  set: (open: boolean) => {
    if (!open) removal.value = null;
  },
});
const readGuard = createRequestGuard(),
  movieGuard = createRequestGuard(),
  mutationGuard = createRequestGuard();
let readController: AbortController | undefined,
  movieController: AbortController | undefined,
  mutationController: AbortController | undefined;
let searchTimer: ReturnType<typeof setTimeout> | undefined,
  movieTimer: ReturnType<typeof setTimeout> | undefined;
const effectiveMovieId = computed(() => props.movie?.id ?? props.movieIdFilter);

async function load(): Promise<void> {
  const current = readGuard.begin();

  readController?.abort();
  if (!userId.value) {
    items.value = [];
    total.value = 0;
    loading.value = false;
    emit("stats", null);

    return;
  }

  readController = new AbortController();
  loading.value = true;
  loadError.value = "";
  try {
    const result = await listDiary(
      userId.value,
      {
        limit: props.compact ? 5 : 20,
        offset: props.compact ? 0 : (page.value - 1) * 20,
        movieId: effectiveMovieId.value,
        q: debouncedSearch.value || undefined,
        isRewatch: rewatchFilter.value,
        ...(props.compact ? {} : diaryMonthRange(period.value ?? "")),
      },
      readController.signal
    );

    if (!current()) return;
    items.value = result.items;
    total.value = result.total;
    today.value = result.today;
    if (rewatchFilter.value === undefined) summary.value = result.stats;
    emit("stats", result.stats);
  } catch (error) {
    if (current()) {
      loadError.value =
        getApiResponseMessage(error) || "Не удалось загрузить дневник";

      emit("stats", null);
    }
  } finally {
    if (current()) loading.value = false;
  }
}

async function loadMovies(query = ""): Promise<void> {
  const current = movieGuard.begin();

  movieController?.abort();
  if (!formOpen.value || props.movie || editing.value || !userId.value) return;
  movieController = new AbortController();
  moviesLoading.value = true;
  try {
    const result = await diaryMovies(
      userId.value,
      query,
      movieController.signal
    );

    if (current()) movies.value = result;
  } catch (error) {
    if (current())
      formError.value =
        getApiResponseMessage(error) || "Не удалось загрузить коллекцию";
  } finally {
    if (current()) moviesLoading.value = false;
  }
}

function searchMovies(query: string): void {
  clearTimeout(movieTimer);
  movieGuard.invalidate();
  movieController?.abort();
  movieTimer = setTimeout(() => {
    void loadMovies(query);
  }, 250);
}

function openForm(entry: DiaryEntry | null = null): void {
  editor.value = { entry, duplicate: null };
  formError.value = "";
  formEpoch.value++;
  if (!entry && !props.movie) void loadMovies();
}

async function save(submission: {
  values: DiaryValues;
  movieId: string;
  requestId: string;
  allowDuplicate: boolean;
}): Promise<void> {
  if (saving.value || !userId.value) return;

  const owner = userId.value,
    entry = editing.value,
    current = mutationGuard.begin();

  mutationController?.abort();
  mutationController = new AbortController();
  mutation.value = "save";
  formError.value = "";
  try {
    const { viewedOn, scope, season, isRewatch, rating, note } =
      submission.values;
    const values = { viewedOn, scope, season, isRewatch, rating, note };
    const result = entry
      ? await updateDiary(
          owner,
          entry.id,
          {
            ...values,
            revision: entry.revision,
            allowDuplicate: submission.allowDuplicate,
          },
          mutationController.signal
        )
      : await createDiary(
          owner,
          {
            ...submission.values,
            movieId: submission.movieId,
            requestId: submission.requestId,
            allowDuplicate: submission.allowDuplicate,
          },
          mutationController.signal
        );

    if (!current()) return;
    if (result.status === "duplicate") {
      if (editor.value)
        editor.value = { ...editor.value, duplicate: result.entry };

      return;
    }

    formOpen.value = false;
    if (!props.compact) {
      period.value = result.entry.viewedOn.slice(0, 7);
      page.value = 1;
      rewatchFilter.value = undefined;
      search.value = "";
      debouncedSearch.value = "";
    }

    if (result.collectionUpdated) emit("collectionUpdated");
    await load();
    if (current())
      message.success(
        entry ? "Запись обновлена" : "Просмотр добавлен в дневник"
      );
  } catch (error) {
    if (current())
      formError.value =
        getApiResponseMessage(error) || "Не удалось сохранить просмотр";
  } finally {
    if (current()) mutation.value = null;
  }
}

function askRemove(entry: DiaryEntry): void {
  removal.value = entry;
}

async function confirmRemove(): Promise<void> {
  if (saving.value || !removal.value || !userId.value) return;

  const entry = removal.value,
    current = mutationGuard.begin();

  mutationController = new AbortController();
  mutation.value = "remove";
  try {
    await removeDiary(
      userId.value,
      entry.id,
      entry.revision,
      mutationController.signal
    );

    if (!current()) return;
    summary.value = undefined;
    deleteOpen.value = false;
    if (page.value > 1 && items.value.length === 1) page.value--;
    else await load();
    if (current()) message.success("Запись удалена. Коллекция сохранена.");
  } catch (error) {
    if (current())
      message.error(
        getApiResponseMessage(error) || "Не удалось удалить запись"
      );
  } finally {
    if (current()) mutation.value = null;
  }
}

function resetSession(): void {
  summary.value = undefined;
  readGuard.invalidate();
  movieGuard.invalidate();
  mutationGuard.invalidate();
  readController?.abort();
  movieController?.abort();
  mutationController?.abort();
  clearTimeout(searchTimer);
  clearTimeout(movieTimer);
  items.value = [];
  total.value = 0;
  movies.value = [];
  formOpen.value = false;
  deleteOpen.value = false;
  mutation.value = null;
  moviesLoading.value = false;
  loadError.value = "";
  formError.value = "";
  emit("stats", null);
}

watch(
  [userId, () => main.sessionRevision, effectiveMovieId],
  () => {
    resetSession();
    page.value = 1;
    void load();
  },
  { immediate: true, flush: "sync" }
);

watch([period, rewatchFilter, debouncedSearch], () => {
  if (page.value !== 1) page.value = 1;
  else void load();
});

watch([page, timezone], () => {
  void load();
});

watch(search, (value) => {
  clearTimeout(searchTimer);
  readGuard.invalidate();
  readController?.abort();
  searchTimer = setTimeout(() => {
    if (debouncedSearch.value === value.trim()) void load();
    else debouncedSearch.value = value.trim();
  }, 250);
});

watch(formOpen, (value) => {
  if (!value) {
    movieGuard.invalidate();
    movieController?.abort();
    clearTimeout(movieTimer);
    moviesLoading.value = false;
  }
});

onBeforeUnmount(resetSession);
</script>

<template>
  <section
    class="watch-diary"
    :class="{ 'watch-diary_compact': compact }"
    :aria-busy="loading || saving"
    aria-label="Дневник просмотров"
  >
    <div class="watch-diary__toolbar">
      <div v-if="compact" class="watch-diary__heading">
        <SectionHeading
          title="Дневник просмотров"
          icon="ph:book-open-text"
          :count="total"
        />
      </div>
      <div v-else class="watch-diary__filters">
        <div
          role="group"
          aria-label="Тип просмотра"
          class="diary-kinds section-tabs"
        >
          <button
            v-for="kind in kinds"
            :key="kind.label"
            :aria-label="kind.label"
            type="button"
            :aria-pressed="rewatchFilter === kind.value"
            @click="rewatchFilter = kind.value"
          >
            {{ kind.label }}
            <span
              v-if="kind.count != null"
              class="section-count"
              :title="String(kind.count)"
              >{{ kind.count.toLocaleString("ru-RU") }}</span
            >
          </button>
        </div>
        <ADatePicker
          v-model:value="period"
          class="diary-date-picker"
          popup-class-name="diary-calendar-popup"
          picker="month"
          value-format="YYYY-MM"
          format="MM.YYYY"
          size="large"
          :allow-clear="false"
          :locale="dateLocale"
          :input-read-only="true"
          placeholder="Все месяцы"
          aria-label="Месяц дневника"
        >
          <template #suffixIcon>
            <BaseIcon name="ph:calendar-blank" :width="18" :height="18" />
            <button
              v-if="period"
              type="button"
              class="diary-field-clear"
              aria-label="Сбросить месяц"
              @mousedown.prevent.stop
              @keydown.stop
              @click.prevent.stop="period = undefined"
            >
              <BaseIcon name="ph:x" :width="16" :height="16" />
            </button>
          </template>
        </ADatePicker>
        <AInput
          v-model:value="search"
          aria-label="Поиск по дневнику"
          placeholder="Название произведения"
          :maxlength="200"
          ><template #prefix
            ><BaseIcon name="ph:magnifying-glass" :width="18" :height="18"
          /></template>
          <template #suffix>
            <button
              v-if="search"
              type="button"
              class="diary-field-clear"
              aria-label="Очистить поиск"
              @click="search = ''"
            >
              <BaseIcon name="ph:x" :width="16" :height="16" />
            </button>
          </template>
        </AInput>
      </div>
      <AButton
        data-diary-add
        :type="compact ? 'default' : 'primary'"
        :disabled="saving"
        @click="openForm()"
        ><BaseIcon
          :name="compact && total ? 'ph:arrows-clockwise' : 'ph:plus'"
          :width="18"
          :height="18"
        />{{
          compact && total ? "Записать пересмотр" : "Записать просмотр"
        }}</AButton
      >
    </div>
    <div v-if="movieIdFilter && !compact" class="watch-diary__filter-note">
      Показана история одного произведения<AButton
        type="link"
        @click="emit('clearFilter')"
        >Сбросить</AButton
      >
    </div>
    <div v-if="loadError" class="watch-diary__error" role="alert">
      <p>{{ loadError }}</p>
      <AButton data-diary-retry @click="load">Повторить</AButton>
    </div>
    <div v-else-if="loading && !items.length" class="watch-diary__loading">
      <AppSpinner :size="28" /><span>Загружаем дневник</span>
    </div>
    <DiaryList
      v-else-if="items.length"
      :items="items"
      :compact="compact"
      :busy="saving"
      @edit="openForm"
      @remove="askRemove"
      @open-movie="router.push({ name: 'detail', params: { id: $event } })"
    />
    <div v-else class="watch-diary__empty">
      <BaseIcon name="ph:book-open-text" :width="30" :height="30" />
      <h3>Пока нет записей</h3>
      <p>
        {{
          compact
            ? "Запишите просмотр — он появится здесь."
            : "Добавьте первый просмотр или измените фильтры."
        }}
      </p>
    </div>
    <APagination
      v-if="!compact && total > 20"
      :current="page"
      :page-size="20"
      :total="total"
      :show-size-changer="false"
      size="small"
      @change="page = $event"
    />
    <AButton
      v-if="compact && total"
      type="link"
      class="watch-diary__all"
      @click="
        router.push({ name: 'library-diary', query: { movieId: movie?.id } })
      "
    >
      <span class="watch-diary__all-content">
        Весь дневник<BaseIcon name="ph:arrow-right" :width="18" :height="18" />
      </span>
    </AButton>
    <p v-if="!compact" class="watch-diary__privacy">
      <BaseIcon name="ph:lock-simple" :width="16" :height="16" />Дневник виден
      только вам. Заметки не публикуются в отзывах.
    </p>
    <DiaryForm
      v-if="formOpen"
      :key="formEpoch"
      v-model="formOpen"
      :movie="movie"
      :entry="editing"
      :movies="movies"
      :today="today"
      :busy="saving"
      :loading-movies="moviesLoading"
      :duplicate="duplicate"
      :error="formError"
      :rewatch-suggestion="compact && total > 0"
      @search="searchMovies"
      @confirm="save"
      @open-duplicate="openForm"
    />
    <ConfirmDialog
      v-model="deleteOpen"
      title="Удалить запись дневника?"
      :subject="
        removal ? `${removal.movie.title}\u2002${removal.viewedOn}` : ''
      "
      description="Произведение, текущая оценка и прогресс останутся в коллекции."
      confirm-text="Удалить запись"
      :loading="saving"
      @confirm="confirmRemove"
    />
  </section>
</template>

<style scoped lang="scss">
@use "@/styles/media" as *;

.watch-diary {
  min-width: 0;
  padding: 24px 28px;
  background: var(--fv-color-bg-primary);
  border-radius: var(--fv-radius-lg);
  box-shadow: var(--fv-shadow-card);

  &:not(.watch-diary_compact) {
    padding: 0;
    background: transparent;
    box-shadow: none;
    .watch-diary__toolbar {
      padding-bottom: 14px;
      border-bottom: 1px solid var(--fv-color-border);
    }
    .watch-diary__filters :deep(.ant-input-affix-wrapper),
    .watch-diary__filters :deep(.ant-picker) {
      background-color: var(--fv-color-bg-primary) !important;
      border-radius: 12px;
    }
    .watch-diary__filters :deep(.ant-input-affix-wrapper input) {
      background: none;
    }
    .diary-kinds {
      max-width: 100%;
      margin-right: auto;
      gap: 14px;
    }
    .diary-kinds button {
      padding: 0;
    }
    .section-count {
      background: var(--fv-color-bg-primary);
      padding: 3px 6px;
      border-radius: 7px;
    }
    button[aria-pressed="true"] .section-count {
      background: var(--fv-color-brand-button);
      color: white;
    }
    @include mediaMax(1120px) {
      .diary-kinds {
        flex-basis: 100%;
      }
      .watch-diary__filters :deep(.ant-input-affix-wrapper) {
        flex: 1;
        min-width: 160px;
      }
    }
    @include mediaMax(767px) {
      .watch-diary__filters {
        flex: 1 1 100%;
      }
    }
    @include mediaMax(480px) {
      .diary-kinds {
        gap: 10px;
        justify-content: space-between;
      }
      .diary-kinds button {
        gap: 3px;
      }
      .diary-kinds button:not([aria-pressed="true"]) .section-count {
        display: none;
      }
      .watch-diary__filters :deep(.ant-picker) {
        width: 100%;
      }
    }
    @include mediaMax(355px) {
      .diary-kinds button .section-count {
        display: none;
      }
    }
  }
  &__toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    flex-wrap: wrap;
    margin-bottom: 14px;
  }

  &__toolbar :deep(.ant-btn) {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    min-height: 44px;
    height: auto;
    white-space: normal;
  }

  &__filters {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 10px;
    min-width: 0;
    flex: 1;
  }

  &__filters :deep(.ant-picker) {
    width: 150px;
    min-height: 44px;
  }

  &__filters :deep(.ant-input-affix-wrapper) {
    width: min(270px, 100%);
    min-height: 44px;
  }

  &__toolbar > :deep(.ant-btn) {
    max-width: 100%;
    flex: none;
  }

  &_compact {
    display: flex;
    flex-direction: column;

    .watch-diary__toolbar {
      display: contents;
    }

    [data-diary-add] {
      order: 1;
      width: 100%;
      margin-top: 4px;
      color: var(--fv-color-text-primary);
      font-weight: 500;
    }

    .watch-diary__all {
      order: 2;
      justify-content: center;
      padding-inline: 0;
      margin: 6px 0 -10px;
      color: var(--fv-color-text-secondary);
      font-weight: 500;
    }
  }

  &__loading,
  &__empty {
    display: grid;
    justify-items: center;
    gap: 10px;
    padding: 32px 12px;
    color: var(--fv-color-text-secondary);
    text-align: center;
  }

  &__empty h3 {
    margin: 0;
    font-size: 18px;
    color: var(--fv-color-text-primary);
  }

  &__empty p {
    margin: 0;
    font-size: 14px;
  }

  &__error {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 16px 0;
    color: var(--fv-color-negative);

    p {
      margin: 0;
    }
  }

  &__privacy {
    display: flex;
    align-items: flex-start;
    gap: 8px;
    padding-top: 18px;
    margin: 18px 0 0;
    border-top: 1px solid var(--fv-color-border);
    color: var(--fv-color-text-secondary);
    font-size: 13px;
  }

  &__privacy :deep(svg) {
    flex: none;
  }

  &__all {
    display: inline-flex;
    align-items: center;
    padding-left: 0;
  }

  &__all-content {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    line-height: 1;

    :deep(svg) {
      display: block;
      flex: none;
    }
  }

  &__filter-note {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    font-size: 13px;
    color: var(--fv-color-text-secondary);
  }

  :deep(.ant-pagination) {
    margin-top: 16px;
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }

  @include mediaMax(767px) {
    padding: 22px 18px;

    &__toolbar {
      align-items: flex-start;
    }

    &__filters {
      width: 100%;
    }

    &__filters :deep(.ant-input-affix-wrapper) {
      width: 100%;
    }

    &__toolbar > :deep(.ant-btn) {
      width: 100%;
    }

    &:not(.watch-diary_compact) &__toolbar > :deep(.ant-btn) {
      order: -1;
    }

    &__privacy {
      font-size: 12px;
    }
  }
}
</style>

<style lang="scss">
.diary-date-picker {
  .ant-picker-input {
    gap: 8px;
  }

  .ant-picker-suffix {
    align-items: center;
    margin-inline-start: 0;
    gap: 8px;
    color: var(--fv-color-text-tertiary);

    > :not(:last-child) {
      margin-inline-end: 0;
    }
  }
}

.diary-field-clear {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 24px;
  height: 24px;
  padding: 4px;
  border: 0;
  cursor: pointer;
  pointer-events: auto;
  background: transparent;
  color: var(--fv-color-text-secondary);
  border-radius: 6px;

  &:hover:not(:disabled) {
    background: var(--fv-color-accent-soft);
    color: var(--fv-color-accent);
  }
}

.diary-calendar-popup {
  font-family: var(--fv-font-ui);

  .ant-picker-panel-container {
    border: 1px solid var(--fv-color-border);
    border-radius: var(--fv-radius-md);
    box-shadow: var(--fv-shadow-card);
  }

  .ant-picker-header button {
    font-family: inherit;
  }

  .ant-picker-today-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-height: 36px;
    padding: 0 14px;
    border-radius: var(--fv-radius-control);
    color: var(--fv-color-accent);
    text-decoration: none;

    &:hover {
      background: var(--fv-color-accent-soft);
    }
  }
}
</style>
