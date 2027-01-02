<script setup lang="ts">
import {
  blurAfterTouchSelect,
  selectPopupContainer,
} from "@/utils/touchSelect";
import {
  computed,
  nextTick,
  useTemplateRef,
  onBeforeUnmount,
  ref,
  shallowRef,
  watch,
} from "vue";
import CreateSuccess from "@/components/CreateMovie/CreateSuccess.vue";
import {
  importTvdb,
  previewTvdb,
  searchTvdb,
  type TvdbCandidate,
  type TvdbPreview,
} from "@/services/tvdb";
import { getApiResponseMessage } from "@/services/api";
import TvdbResults from "./TvdbResults.vue";
import SkeletonBar from "@/components/Skeleton/SkeletonBar.vue";
import BaseIcon from "@/components/BaseIcon/BaseIcon.vue";
import NumberField from "@/components/NumberField/NumberField.vue";
import {
  MIN_MEDIA_YEAR,
  maxMediaYear,
  isOptionalInteger,
} from "@/utils/media-numbers";
import TvdbImportForm from "./TvdbImportForm.vue";
import { Select as ASelect } from "ant-design-vue";

const props = withDefaults(
  defineProps<{
    userId: string;
    sessionRevision: number;
    isAdmin?: boolean;
    active?: boolean;
  }>(),
  { active: true }
);
const emit = defineEmits<{ manual: [title: string]; added: [] }>();

defineSlots<{
  heading?: (props: { compact: boolean; busy: boolean }) => unknown;
}>();

const panel = useTemplateRef("panel");
const retryButton = useTemplateRef<HTMLButtonElement>("retryButton");

watch(
  retryButton,
  (button) => {
    if (props.active) button?.focus();
  },
  { flush: "post" }
);

const filtersOpen = shallowRef(false);
const filters = computed(() =>
  [
    type.value === "series"
      ? "Сериалы и выпуски"
      : type.value === "movie"
      ? "Фильмы"
      : "",
    year.value && Number.isFinite(year.value) ? String(year.value) : "",
  ]
    .filter(Boolean)
    .join(", ")
);
const choice = shallowRef<TvdbCandidate>();
let returnScroll = 0;
const query = ref("");
const type = ref("");
const year = ref<number>();

type TvdbScreen =
  | { view: "search" }
  | { view: "preview"; preview: TvdbPreview }
  | {
      view: "complete";
      result: { movieId: string; alreadyInCollection: boolean; title?: string };
    };
type TvdbOperation = "search" | "preview" | "import";

const screen = shallowRef<TvdbScreen>({ view: "search" });
const searchResults = ref<TvdbCandidate[] | null>(null);
const results = computed(() => searchResults.value ?? []);
const searched = computed(() => searchResults.value !== null);
const preview = computed(() =>
  screen.value.view === "preview" ? screen.value.preview : null
);
const success = computed(() =>
  screen.value.view === "complete" ? screen.value.result : null
);
const pendingOperation = shallowRef<TvdbOperation | null>(null);
const busy = computed(() => pendingOperation.value !== null);
const error = ref("");
let revision = 0;
let controller: AbortController | undefined;

function cancel(): void {
  revision++;
  controller?.abort();
  pendingOperation.value = null;
}

function scroll(top: number): void {
  document.scrollingElement?.scrollTo?.({ top, behavior: "instant" });
}

watch(
  () => screen.value.view,
  (view) => {
    if (view === "search" || props.active === false) return;
    scroll(0);
  },
  { flush: "post" }
);

watch(
  () => props.active,
  (active) => {
    if (active === false && pendingOperation.value !== "import") cancel();
  }
);

async function backToResults(): Promise<void> {
  if (busy.value) return;
  screen.value = { view: "search" };
  error.value = "";
  await nextTick();
  if (props.active === false) return;
  scroll(returnScroll);

  const index = results.value.findIndex(
    (item) => item.id === choice.value?.id && item.type === choice.value?.type
  );
  const row =
    panel.value?.querySelectorAll<HTMLButtonElement>("[data-tvdb-select]")[
      index
    ];

  row?.focus({ preventScroll: true });
  if (
    row &&
    (row.getBoundingClientRect().top <
      (document.querySelector(".topbar")?.getBoundingClientRect().bottom ??
        0) ||
      row.getBoundingClientRect().bottom > window.innerHeight)
  )
    row.scrollIntoView?.({ block: "center" });
}

function revealYearError(event: Event): void {
  if ((event.target as HTMLInputElement).id === "tvdb-search-year") {
    filtersOpen.value = true;
    void nextTick(() => (event.target as HTMLInputElement).focus());
  }
}

function clearFilters(): void {
  type.value = "";
  year.value = undefined;
  filtersOpen.value = false;
  if (query.value.trim()) void search();
}

function retry(): void {
  if (choice.value) void select(choice.value, true);
  else void search();
}

watch(
  () => [props.userId, props.sessionRevision],
  () => {
    cancel();
    query.value = "";
    choice.value = undefined;
    type.value = "";
    year.value = undefined;
    filtersOpen.value = false;
    searchResults.value = null;
    screen.value = { view: "search" };
    error.value = "";
  },
  { flush: "sync" }
);

onBeforeUnmount(cancel);
async function run(
  operation: TvdbOperation,
  action: (signal: AbortSignal) => Promise<void>
): Promise<void> {
  cancel();
  if (!props.userId) return;

  const requestRevision = revision;

  controller = new AbortController();
  pendingOperation.value = operation;
  error.value = "";
  try {
    await action(controller.signal);
  } catch (reason) {
    if (requestRevision === revision)
      error.value =
        getApiResponseMessage(reason) ||
        "Не удалось получить данные TheTVDB. Повторите попытку.";
  } finally {
    if (requestRevision === revision) pendingOperation.value = null;
  }
}

async function search(): Promise<void> {
  if (busy.value || !query.value.trim()) return;
  choice.value = undefined;
  if (!isOptionalInteger(year.value, MIN_MEDIA_YEAR, maxMediaYear())) {
    filtersOpen.value = true;
    error.value = `Укажите год из 4 цифр, от ${MIN_MEDIA_YEAR} до ${maxMediaYear()}`;

    return;
  }

  await run("search", async (signal) => {
    const data = await searchTvdb(
      query.value.trim(),
      type.value,
      year.value || undefined,
      signal
    );

    if (signal.aborted) return;
    filtersOpen.value = false;
    searchResults.value = data;
    screen.value = { view: "search" };
  });
}

async function select(
  candidate: TvdbCandidate,
  retrying = false
): Promise<void> {
  if (busy.value) return;
  choice.value = candidate;
  if (!retrying) returnScroll = window.scrollY;
  if (candidate.inCollection && candidate.localMovieId) {
    screen.value = {
      view: "complete",
      result: { movieId: candidate.localMovieId, alreadyInCollection: true },
    };

    return;
  }

  await run("preview", async (signal) => {
    const data = await previewTvdb(candidate, signal);

    if (!signal.aborted) screen.value = { view: "preview", preview: data };
  });
}

async function confirm(payload: Record<string, unknown>): Promise<void> {
  if (busy.value) return;
  await run("import", async (signal) => {
    const result = await importTvdb(payload, signal);

    if (signal.aborted) return;

    const title =
      typeof payload.title === "string"
        ? payload.title
        : preview.value?.localMatches.find(
            (match) => match.id === payload.existingMovieId
          )?.title || preview.value?.title;

    screen.value = { view: "complete", result: { ...result, title } };
    searchResults.value = results.value.map((item) =>
      item.id === payload.id && item.type === payload.type
        ? { ...item, localMovieId: result.movieId, inCollection: true }
        : item
    );

    emit("added");
  });
}
</script>
<template>
  <section ref="panel" class="tvdb" :aria-busy="busy">
    <CreateSuccess
      v-if="success"
      :movie-id="success.movieId"
      :already="success.alreadyInCollection"
      :title="
        success.title ||
        choice?.title ||
        choice?.titleEn ||
        choice?.originalTitle ||
        ''
      "
      @again="backToResults"
    />
    <TvdbImportForm
      v-else-if="preview"
      :key="preview.type + ':' + preview.id"
      :preview="preview"
      :is-admin="isAdmin"
      :busy="busy"
      :request-error="error"
      @confirm="confirm"
      @back="backToResults"
    >
      <slot name="heading" :compact="true" :busy="busy" />
    </TvdbImportForm>
    <template v-else>
      <slot name="heading" :compact="false" :busy="false" />
      <div class="cm-search-body">
        <form
          class="tvdb-search"
          :class="{ 'tvdb-search--open': filtersOpen }"
          aria-label="Поиск TheTVDB"
          @submit.prevent="search"
          @invalid.capture="revealYearError"
          @keydown.esc="filtersOpen = false"
        >
          <label class="tvdb-search__query">
            <BaseIcon
              name="ph:magnifying-glass"
              :width="20"
              :height="20"
              aria-hidden="true"
            />
            <input
              v-model="query"
              class="fv-native-field"
              type="search"
              aria-label="Название для поиска"
              placeholder="Например, Дюна"
              maxlength="200"
              required
              enterkeyhint="search"
              :disabled="busy"
            />
          </label>
          <button
            type="button"
            class="cm-button tvdb-search__filters"
            aria-label="Формат и год"
            aria-controls="tvdb-filters"
            :aria-expanded="filtersOpen"
            :disabled="busy"
            @click="filtersOpen = !filtersOpen"
          >
            <BaseIcon
              name="ph:sliders-horizontal"
              :width="18"
              :height="18"
              aria-hidden="true"
            />
          </button>
          <div id="tvdb-filters" class="tvdb-limits">
            <ASelect
              @select="blurAfterTouchSelect"
              :get-popup-container="selectPopupContainer"
              :list-height="160"
              id="tvdb-search-format"
              v-model:value="type"
              class="tvdb-search__format"
              aria-label="Формат"
              size="large"
              :disabled="busy"
              :options="[
                { value: '', label: 'Все форматы' },
                { value: 'movie', label: 'Фильмы' },
                { value: 'series', label: 'Сериалы и выпуски' },
              ]"
            >
              <template #suffixIcon
                ><BaseIcon name="ph:caret-down" :width="16" :height="16"
              /></template>
            </ASelect>

            <NumberField
              id="tvdb-search-year"
              v-model="year"
              placeholder="Год"
              label="Год, необязательно"
              :controls="false"
              :min="MIN_MEDIA_YEAR"
              :max="maxMediaYear()"
              :min-digits="4"
              :max-digits="4"
              :disabled="busy"
            />
          </div>
          <button
            class="cm-button cm-button--primary tvdb-search__submit"
            type="submit"
            :disabled="busy"
            aria-label="Найти"
          >
            <BaseIcon
              :name="
                pendingOperation === 'search'
                  ? 'ph:clock'
                  : 'ph:magnifying-glass'
              "
              :width="18"
              :height="18"
              aria-hidden="true"
            />
            <span class="find-label">{{
              pendingOperation === "search" ? "Ищем…" : "Найти"
            }}</span>
          </button>
          <button
            v-if="filters && !filtersOpen"
            type="button"
            class="cm-pill active-filters"
            :disabled="busy"
            aria-label="Сбросить фильтры"
            @click="clearFilters"
          >
            {{ filters
            }}<BaseIcon
              name="ph:x"
              :width="14"
              :height="14"
              aria-hidden="true"
            />
          </button>
        </form>
        <p v-if="!searched && !error && !busy" class="cm-hint">
          Ищите по русскому или английскому названию. Год поможет отличить
          версии.
        </p>
      </div>
      <div v-if="error" class="cm-card state" role="alert">
        <BaseIcon
          name="ph:warning-circle"
          :width="32"
          :height="32"
          aria-hidden="true"
        />
        <p>{{ error }}</p>
        <button
          ref="retryButton"
          type="button"
          class="cm-button"
          @click="retry"
        >
          Повторить
        </button>
      </div>
      <div
        v-if="pendingOperation === 'search'"
        class="cm-card state"
        role="status"
        aria-label="Поиск"
      >
        <SkeletonBar v-for="i in 3" :key="i" height="76px" />
        <button class="cm-link" type="button" @click="cancel">
          Отменить поиск
        </button>
      </div>
      <TvdbResults
        v-else-if="results.length"
        :results="results"
        :busy="busy"
        :pending="busy ? choice : undefined"
        @select="select"
      />
      <div v-else-if="searched && !error" class="cm-card state" role="status">
        <BaseIcon
          name="ph:magnifying-glass"
          :width="32"
          :height="32"
          aria-hidden="true"
        />
        <h2 class="cm-title">Ничего не найдено</h2>
        <p class="cm-hint">Попробуйте другое название или снимите фильтры.</p>
        <button
          v-if="filters"
          type="button"
          class="cm-link"
          @click="clearFilters"
        >
          Сбросить фильтры
        </button>
      </div>
      <div v-if="searched || error" class="tvdb-end">
        <button
          type="button"
          class="cm-link"
          :disabled="busy"
          @click="emit('manual', query)"
        >
          <BaseIcon
            name="ph:pencil-simple"
            :width="18"
            :height="18"
            aria-hidden="true"
          />Добавить вручную
        </button>
      </div>
    </template>
    <p class="tvdb-attribution">
      Данные предоставлены
      <a href="https://thetvdb.com" target="_blank" rel="noopener noreferrer"
        >TheTVDB
        <BaseIcon
          name="ph:arrow-up-right"
          :width="14"
          :height="14"
          aria-hidden="true"
      /></a>
    </p>
  </section>
</template>
<style scoped lang="scss">
@use "@/styles/media" as *;
.tvdb-search {
  &__query {
    position: relative;
    min-width: 0;
    svg {
      position: absolute;
      top: 12px;
      left: 14px;
      color: var(--fv-color-text-secondary);
      pointer-events: none;
    }
    input.fv-native-field {
      padding-left: 44px;
    }
  }
  .tvdb-limits {
    display: contents;
  }
  .tvdb-search__filters,
  .active-filters {
    display: none;
  }
  .tvdb-search__submit {
    align-self: start;
    margin-top: 2px;
    svg {
      display: none;
    }
  }
  + .cm-hint {
    margin-top: 14px;
  }
}
.state {
  margin-top: 20px;
  display: grid;
  justify-items: center;
  gap: 12px;
  text-align: center;
  p {
    margin: 0;
  }
}
.tvdb-end {
  text-align: center;
  margin: 10px auto;
}
.tvdb-attribution {
  margin: 14px 0 0;
  text-align: center;
  font-size: 13px;
  color: var(--fv-color-text-secondary);
  a {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    color: inherit;
    text-underline-offset: 3px;
  }
}
@include mediaMax(767.98px) {
  .tvdb-search {
    &__query {
      svg {
        display: none;
      }
      input.fv-native-field {
        padding-left: 12px;
        font-size: 16px;
      }
    }
    .tvdb-limits {
      display: none;
    }
    &--open .tvdb-limits {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 78px;
      grid-column: 1/-1;
      grid-row: 2;
      align-items: start;
      gap: 6px;
      :deep(.number-control) {
        display: contents;
      }
      :deep(.number-control__error) {
        grid-column: 1/-1;
        margin: 0;
      }
    }
    .tvdb-search__format :deep(.ant-select-selector) {
      padding-inline: 9px;
      font-size: 14px;
    }
    .tvdb-search__submit,
    .tvdb-search__filters {
      display: flex;
      padding: 0;
      width: 44px;
      margin: 0;
      svg {
        display: block;
      }
      .find-label {
        display: none;
      }
    }
    .active-filters {
      display: inline-flex;
      grid-column: 1/-1;
      justify-self: start;
    }
  }
}
</style>
