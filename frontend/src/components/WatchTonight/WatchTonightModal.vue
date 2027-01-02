<script setup lang="ts">
import { computed, onBeforeUnmount, ref, useTemplateRef, watch } from "vue";
import { useRouter } from "vue-router";
import BaseIcon from "@/components/BaseIcon/BaseIcon.vue";
import BaseModal from "@/components/BaseModal/BaseModal.vue";
import WatchTonightCard from "./WatchTonightCard.vue";
import WatchTonightFilter from "./WatchTonightFilter.vue";
import { useMainStore } from "@/state/state";
import { fetchWatchTonight } from "@/services/watchTonight";
import type { MovieApiResponse } from "@/stores/movies/types";
import {
  GenreLabels,
  GenreValues,
} from "@/components/Genres/constants/genres.constants";
import { pluralize } from "@/utils";
import { createRequestGuard } from "@/utils/requestGuard";

const props = defineProps<{ modelValue: boolean }>();
const emit = defineEmits<{ "update:modelValue": [value: boolean] }>();
const main = useMainStore();
const router = useRouter();
const content = useTemplateRef<HTMLDivElement>("content");
const movies = ref<MovieApiResponse[]>([]);
const selected = ref<MovieApiResponse | null>(null);
const seen = ref(new Set<string>());
const kind = ref("any");
const genre = ref("any");
const phase = ref<"idle" | "loading" | "ready" | "error">("idle");
const guard = createRequestGuard();
let controller: AbortController | undefined;
const typeOptions = [
  { value: "any", label: "Любой тип" },
  { value: "film", label: "Фильм" },
  { value: "series", label: "Сериал" },
  { value: "ANIME", label: "Аниме" },
  { value: "ANIMATION", label: "Мультфильм" },
  { value: "TV_SHOW", label: "ТВ-шоу" },
];
const genreOptions = [
  { value: "any", label: "Любой жанр" },
  ...GenreValues.map((value) => ({ value, label: GenreLabels[value] })),
];
const filtered = computed(() =>
  movies.value.filter((movie) => {
    const type =
      !movie.contentKind || movie.contentKind === "GENERAL"
        ? movie.isSerial
          ? "series"
          : "film"
        : movie.contentKind;

    return (
      (kind.value === "any" || type === kind.value) &&
      (genre.value === "any" ||
        movie.genres.some(
          (value) => value.toUpperCase() === genre.value.toUpperCase()
        ))
    );
  })
);
const remaining = computed(() => filtered.value.length - seen.value.size);
const allShown = computed(
  () => filtered.value.length > 1 && remaining.value === 0
);
const showFilters = computed(
  () => phase.value === "ready" && movies.value.length > 0
);
const availability = computed(() => {
  if (filtered.value.length === 1) return "Единственный вариант";
  if (allShown.value) return "Все варианты показаны";

  return `Ещё ${pluralize(remaining.value, [
    "вариант",
    "варианта",
    "вариантов",
  ])} без повторов`;
});
const message = computed(() => {
  if (phase.value === "loading") {
    return {
      icon: "ph:circle-dashed",
      title: "Загружаем список…",
      text: "Проверяем, что вы отложили и ещё не начали смотреть.",
    };
  }

  if (phase.value === "error") {
    return {
      icon: "ph:cloud-warning",
      title: "Не удалось загрузить список",
      text: "Проверьте соединение и попробуйте ещё раз.",
    };
  }

  if (phase.value !== "ready" || selected.value) return null;

  return showFilters.value
    ? {
        icon: "ph:magnifying-glass",
        title: "Нет совпадений",
        text: "Среди отложенных фильмов и сериалов, которые вы ещё не начали смотреть, нет подходящих. Попробуйте другие фильтры.",
      }
    : {
        icon: "ph:bookmarks-simple",
        title: "Пока нечего предложить",
        text: "Отметьте в каталоге то, что хотите посмотреть позже. В подбор попадут только ещё не начатые фильмы и сериалы.",
      };
});

function choose(): void {
  const available = filtered.value.filter((movie) => !seen.value.has(movie.id));

  if (!available.length) return;

  const movie = available[Math.floor(Math.random() * available.length)];

  selected.value = movie;
  seen.value.add(movie.id);
}

function restart(): void {
  seen.value = new Set();
  selected.value = null;
  choose();
}

watch(filtered, restart);
watch(
  selected,
  () => {
    const body = content.value?.closest(".modal__body");

    if (body) body.scrollTop = 0;
  },
  { flush: "post" }
);

function invalidate(): void {
  guard.invalidate();
  controller?.abort();
  movies.value = [];
  selected.value = null;
  seen.value = new Set();
  phase.value = "idle";
  kind.value = "any";
  genre.value = "any";
}

async function load(): Promise<void> {
  if (!main.userData?.id) return;
  controller?.abort();
  controller = new AbortController();

  const isCurrent = guard.begin();
  const id = main.userData.id;

  phase.value = "loading";
  movies.value = [];
  try {
    const result = await fetchWatchTonight(id, controller.signal);

    if (!isCurrent() || main.userData?.id !== id) return;
    movies.value = result;
    phase.value = "ready";
  } catch {
    if (isCurrent()) phase.value = "error";
  }
}

watch(
  () => props.modelValue,
  (open) => {
    if (open) void load();
    else invalidate();
  },
  { immediate: true }
);

watch(
  () => [main.sessionRevision, main.userData?.id],
  () => {
    invalidate();
    emit("update:modelValue", false);
  },
  { flush: "sync" }
);

onBeforeUnmount(invalidate);

function retry(): void {
  content.value
    ?.closest<HTMLElement>('[role="dialog"]')
    ?.focus({ preventScroll: true });

  void load();
}

function resetFilters(): void {
  content.value?.querySelector("select")?.focus({ preventScroll: true });
  kind.value = "any";
  genre.value = "any";
}

function navigate(path: string): void {
  emit("update:modelValue", false);
  void router.push(path);
}
</script>

<template>
  <BaseModal
    :model-value="modelValue"
    layout="form"
    class="watch-tonight"
    @update:model-value="emit('update:modelValue', $event ?? false)"
  >
    <template #title>Что посмотреть сегодня?</template>
    <template #body>
      <div ref="content" class="watch-tonight__content">
        <div v-if="showFilters" class="watch-tonight__filters">
          <WatchTonightFilter
            id="watch-tonight-kind"
            v-model="kind"
            label="Тип"
            icon="ph:film-slate"
            :options="typeOptions"
          />
          <WatchTonightFilter
            id="watch-tonight-genre"
            v-model="genre"
            label="Жанр"
            icon="ph:squares-four"
            :options="genreOptions"
          />
        </div>

        <div v-if="selected && phase === 'ready'" class="watch-tonight__result">
          <WatchTonightCard
            :movie="selected"
            :by-type="kind !== 'any'"
            :by-genre="genre !== 'any'"
            aria-live="polite"
            aria-atomic="true"
          />
          <div class="watch-tonight__progress" role="status">
            <strong>{{ seen.size }} из {{ filtered.length }}</strong>
            <span class="track" aria-hidden="true">
              <span
                :style="{ width: (100 * seen.size) / filtered.length + '%' }"
              />
            </span>
            <span>{{ availability }}</span>
          </div>
        </div>

        <div
          v-else-if="message"
          class="watch-tonight__state"
          :class="phase"
          :role="phase === 'error' ? 'alert' : 'status'"
        >
          <span class="symbol" aria-hidden="true">
            <BaseIcon :name="message.icon" :width="32" :height="32" />
          </span>
          <h3>{{ message.title }}</h3>
          <p>{{ message.text }}</p>
          <button
            v-if="showFilters"
            type="button"
            class="tonight-action primary"
            @click="resetFilters"
          >
            <BaseIcon
              name="ph:arrow-counter-clockwise"
              :width="18"
              :height="18"
            />
            Сбросить фильтры
          </button>
        </div>
      </div>
    </template>
    <template #footer>
      <template v-if="selected && phase === 'ready'">
        <button
          type="button"
          class="tonight-action"
          :disabled="filtered.length === 1"
          @click="allShown ? restart() : choose()"
        >
          <BaseIcon
            :name="allShown ? 'ph:arrow-counter-clockwise' : 'ph:shuffle'"
            :width="18"
            :height="18"
          />
          {{ allShown ? "Начать заново" : "Другой вариант" }}
        </button>
        <button
          type="button"
          class="tonight-action primary"
          @click="navigate(`/detail/${selected.id}`)"
        >
          Открыть карточку
          <BaseIcon name="ph:arrow-right" :width="18" :height="18" />
        </button>
      </template>
      <template v-else>
        <button
          type="button"
          class="tonight-action"
          @click="emit('update:modelValue', false)"
        >
          Закрыть
        </button>
        <button
          v-if="phase === 'error'"
          type="button"
          class="tonight-action primary"
          @click="retry"
        >
          <BaseIcon name="ph:arrow-clockwise" :width="18" :height="18" />
          Повторить
        </button>
        <button
          v-else-if="phase === 'ready' && !movies.length"
          type="button"
          class="tonight-action primary"
          @click="navigate('/library/catalog')"
        >
          <BaseIcon name="ph:squares-four" :width="18" :height="18" />
          Открыть каталог
        </button>
      </template>
    </template>
  </BaseModal>
</template>

<style lang="scss">
@use "@/styles/media" as *;

.modal-backdrop:has(> .watch-tonight) {
  padding: max(30px, env(safe-area-inset-top))
    max(24px, env(safe-area-inset-right)) max(30px, env(safe-area-inset-bottom))
    max(24px, env(safe-area-inset-left));
  background: rgba(16, 21, 31, 0.49);
  backdrop-filter: blur(5px);

  @include mediaMax($tablet - 0.02px) {
    padding: env(safe-area-inset-top) env(safe-area-inset-right) 0
      env(safe-area-inset-left);
  }
  @include mediaMaxHeight(500px) {
    padding-block: env(safe-area-inset-top) 0;
  }
}
.modal.watch-tonight {
  --tonight-target: 40px;
  --tonight-pad: 24px;
  --tonight-gap: 18px;
  --tonight-muted: color-mix(
    in srgb,
    var(--fv-color-text-secondary) 79%,
    var(--fv-color-bg-inverted)
  );
  --tonight-link: color-mix(
    in srgb,
    var(--fv-color-accent) 60%,
    var(--fv-color-bg-inverted)
  );
  --tonight-active: color-mix(
    in srgb,
    var(--fv-color-accent) 12%,
    var(--fv-color-bg-primary)
  );
  max-width: 590px;
  max-height: min(850px, 100%);
  font: 400 15px/1.43 var(--fv-font-ui);

  svg {
    flex: none;
  }
  .modal__header {
    padding: 18px var(--tonight-pad) 14px;
  }
  .modal__header-text {
    display: block;
    overflow: visible;
    font: 700 23px/1.4 var(--fv-font-display);
    letter-spacing: -0.03em;
    text-wrap: pretty;
  }
  .modal__close {
    width: var(--tonight-target);
    height: var(--tonight-target);
    color: var(--tonight-muted);
  }
  .modal__body {
    padding: 4px var(--tonight-pad) 20px;
    scrollbar-gutter: auto;
  }
  .modal__footer {
    flex-wrap: nowrap;
    gap: 10px;
    padding: 14px var(--tonight-pad) max(16px, env(safe-area-inset-bottom));
    border-top: 1px solid var(--fv-color-border);
    .tonight-action {
      min-width: 124px;
      &.primary {
        min-width: 172px;
      }
    }
  }
  &:has(.watch-tonight__result) .modal__footer .tonight-action {
    flex: 1;
  }
  button:focus-visible {
    outline: 2px solid var(--fv-color-accent);
    outline-offset: 2px;
  }

  @include mediaMax($tablet - 0.02px) {
    --tonight-target: 44px;
    --tonight-pad: 18px;
    --tonight-gap: 14px;
    max-width: 540px;
    max-height: min(94%, calc(100% - 6px));

    .modal__grabber::after {
      left: 21px;
      width: 38px;
      background: color-mix(in srgb, var(--tonight-muted) 45%, transparent);
    }
    .modal__header {
      gap: 8px;
      min-height: 72px;
      padding-block: 14px 6px;
    }
    .modal__header-text {
      font-size: clamp(18px, 5.1vw, 21px);
    }
    .modal__body {
      padding-bottom: 16px;
    }
    .modal__footer {
      padding-block: 12px max(14px, env(safe-area-inset-bottom));
      gap: 8px;
      .tonight-action {
        min-width: 0;
        flex: 1;
        padding-inline: 10px;
        gap: 6px;
        &.primary {
          min-width: 0;
          flex: 1.1;
        }
      }
    }
  }
  @include mediaMax(399px) {
    .modal__footer .tonight-action {
      padding-inline: 6px;
    }
  }
  @include mediaMax(374px) {
    --tonight-pad: 14px;
    --tonight-gap: 12px;
    .modal__header-text {
      font-size: 18px;
    }
    .modal__footer {
      flex-direction: column-reverse;
      .tonight-action,
      .tonight-action.primary {
        flex: none;
      }
    }
  }
  @include mediaMaxHeight(500px) {
    --tonight-pad: 16px;
    --tonight-gap: 10px;
    max-height: calc(100% - 4px);

    .modal__grabber {
      display: none;
    }
    .modal__header {
      min-height: 0;
      padding-block: 5px 3px;
    }
    .modal__header-text {
      font-size: 18px;
    }
    .modal__body {
      padding-block: 3px 8px;
    }
    .modal__footer {
      padding-block: 6px max(6px, env(safe-area-inset-bottom));
    }
    @include mediaMin(500px) {
      max-width: 738px;
    }
  }
}
</style>

<style scoped lang="scss">
@use "@/styles/media" as *;

.tonight-action {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: var(--tonight-target);
  max-width: 100%;
  padding: 7px 16px;
  border: 1px solid var(--fv-color-border);
  border-radius: 999px;
  background: var(--fv-color-bg-primary);
  color: var(--fv-color-text-primary);
  font: 500 14px/1.3 var(--fv-font-ui);
  cursor: pointer;
  &.primary {
    background: var(--fv-color-brand-button);
    border-color: transparent;
    color: white;
    font-weight: 700;
  }
  &:disabled {
    opacity: 0.52;
    cursor: default;
  }
  @include mediaHover {
    &:enabled:hover {
      background: var(--tonight-active);
      color: var(--tonight-link);
    }
    &.primary:enabled:hover {
      background: color-mix(in srgb, var(--fv-color-brand-button) 90%, black);
      color: white;
    }
  }
  &:enabled:active {
    filter: brightness(0.91);
  }
}
.watch-tonight__content,
.watch-tonight__result {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--tonight-gap);
}
.watch-tonight__filters {
  display: grid;
  grid-template-columns: minmax(0, 0.94fr) minmax(0, 1.22fr);
  gap: 10px;
}
.watch-tonight__progress {
  display: flex;
  align-items: center;
  gap: 12px;
  color: var(--tonight-muted);
  font-size: 14px;
  line-height: 20px;
  font-variant-numeric: tabular-nums;

  strong {
    white-space: nowrap;
    font-weight: 700;
    color: var(--fv-color-text-primary);
  }
  .track {
    flex: 1;
    overflow: hidden;
    border-radius: 4px;
    height: 4px;
    background: var(--fv-color-border);
    span {
      display: block;
      height: 100%;
      min-width: 9px;
      border-radius: inherit;
      background: var(--fv-color-brand-button);
    }
  }
}
.watch-tonight__state {
  display: grid;
  justify-items: center;
  gap: 10px;
  padding: 22px 4px 26px;
  text-align: center;
  h3 {
    margin: 0;
    font: 700 21px/1.2 var(--fv-font-display);
    letter-spacing: -0.03em;
  }
  p {
    margin: 0;
    max-width: 360px;
    color: var(--tonight-muted);
    text-wrap: balance;
  }
  .symbol {
    display: grid;
    place-items: center;
    width: 64px;
    height: 64px;
    margin-bottom: 5px;
    border-radius: 21px;
    color: var(--tonight-link);
    background: var(--tonight-active);
  }
  &.error .symbol {
    color: color-mix(
      in srgb,
      var(--fv-color-negative) 53%,
      var(--fv-color-bg-inverted)
    );
    background: var(--fv-color-negative-soft);
  }
  &.loading :deep(svg) {
    animation: uiSpinnerSpin 1.4s linear infinite;
    @include mediaReducedMotion {
      animation: none;
    }
  }
  .tonight-action {
    margin-top: 6px;
  }
}
@include mediaTablet {
  .watch-tonight__content:has(.watch-tonight__result) {
    gap: 16px;
  }
}
@include mediaMax($tablet - 0.02px) {
  .watch-tonight__filters {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1.16fr);
    gap: 8px;
  }
  .watch-tonight__progress {
    gap: 10px;
  }
  .watch-tonight__state {
    padding: 14px 0 18px;
    h3 {
      font-size: 19px;
    }
  }
}
@include mediaMax(374px) {
  .watch-tonight__progress {
    gap: 7px;
    font-size: 13px;
  }
}
@include mediaMaxHeight(500px) {
  @include mediaMin(500px) {
    .watch-tonight__content:has(.watch-tonight__filters) {
      grid-template-columns: 146px minmax(0, 1fr);
      gap: 14px;
    }
    .watch-tonight__filters {
      grid-template-columns: minmax(0, 1fr);
      align-content: start;
      gap: 6px;
    }
    .watch-tonight__progress {
      font-size: 13px;
      line-height: 17px;
    }
  }
  .watch-tonight__state {
    padding: 4px;
    gap: 5px;
    .symbol {
      display: none;
    }
    .tonight-action {
      margin-top: 2px;
    }
  }
}
</style>
