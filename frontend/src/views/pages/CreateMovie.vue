<script lang="ts" setup>
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  shallowRef,
  useTemplateRef,
} from "vue";
import { useEventListener } from "@vueuse/core";
import { useMainStore } from "@/state/state";
import { useMoviesStore } from "@/stores/movies/moviesStore";
import { useUserMoviesStore } from "@/stores";
import { useMinLoading } from "@/components/Skeleton/useMinLoading";
import CreateHeading from "@/components/CreateMovie/CreateHeading.vue";
import CreateSuccess from "@/components/CreateMovie/CreateSuccess.vue";
import ManualMovieForm from "@/components/CreateMovie/ManualMovieForm.vue";
import TvdbAdd from "@/components/Tvdb/TvdbAdd.vue";
import TvdbSearchSkeleton from "@/components/Tvdb/TvdbSearchSkeleton.vue";
import { tvdbEnabled } from "@/services/tvdb";

const mainStore = useMainStore();
const moviesStore = useMoviesStore();
const userMoviesStore = useUserMoviesStore();
const userId = computed(() => mainStore.userData?.id || "");
const catalogueEnabled = shallowRef(false);
const addMode = shallowRef<"manual" | "search" | null>(null);
// Отсчёт начинается с проверки после монтирования. Рендер скрытой формы не сокращает показ скелетона.
const checking = shallowRef(false);
const showMinLoading = useMinLoading(() => checking.value, 300);
const showSearchSkeleton = computed(
  () =>
    addMode.value === null || (catalogueEnabled.value && showMinLoading.value)
);
const capabilityRequest = new AbortController();
const manual = useTemplateRef("manual");
const saved = shallowRef<{
  movieId: string;
  title: string;
  draft: boolean;
} | null>(null);
const submitting = shallowRef(false);

const page = useTemplateRef("page");

function keepFieldVisible(): void {
  const field = document.activeElement;

  if (
    !page.value ||
    !(field instanceof HTMLElement) ||
    !page.value.contains(field) ||
    !field.matches("input,textarea")
  )
    return;

  const viewport = window.visualViewport;

  if (viewport && viewport.scale !== 1) return;

  const top = viewport?.offsetTop ?? 0;
  const bottom = top + (viewport?.height ?? window.innerHeight);
  const footer = Array.from(
    page.value.querySelectorAll<HTMLElement>(".cm-footer")
  ).find((el) => el.offsetHeight && getComputedStyle(el).position === "fixed");
  const edge =
    Math.min(bottom, footer?.getBoundingClientRect().top ?? bottom) - 12;
  const start =
    Math.max(
      top,
      document.querySelector(".topbar")?.getBoundingClientRect().bottom ?? 0
    ) + 12;
  const rect = field.getBoundingClientRect();

  if (rect.bottom > edge || rect.top < start) {
    const shift =
      rect.top < start || rect.height > edge - start
        ? rect.top - start
        : rect.bottom - edge;

    window.scrollBy({ top: shift, behavior: "instant" });
  }
}

useEventListener(window.visualViewport ?? window, "resize", keepFieldVisible);
async function checkAvailability(): Promise<void> {
  if (checking.value) return;
  addMode.value = null;
  checking.value = true;

  const enabled = await tvdbEnabled(capabilityRequest.signal);

  if (capabilityRequest.signal.aborted) return;
  checking.value = false;
  catalogueEnabled.value = enabled;
  addMode.value = enabled ? "search" : "manual";
}

onMounted(checkAvailability);

onBeforeUnmount(() => capabilityRequest.abort());

async function changeMode(mode: "search" | "manual"): Promise<void> {
  if (addMode.value === mode) return;
  addMode.value = mode;
  await nextTick();
  page.value
    ?.querySelector<HTMLButtonElement>('.cm-modes [aria-pressed="true"]')
    ?.focus({ preventScroll: true });

  document.scrollingElement?.scrollTo({ top: 0, behavior: "instant" });
}

function addManually(title: string): void {
  manual.value?.prefillTitle(title);
  void changeMode("manual");
}

function refreshImported(): void {
  moviesStore.isMoviesLoaded = false;
  void userMoviesStore.refreshAfterImport(userId.value);
}

function showSuccess(result: {
  movieId: string;
  title: string;
  draft: boolean;
}): void {
  saved.value = result;
  document.scrollingElement?.scrollTo({ top: 0, behavior: "instant" });
}
</script>
<template>
  <div ref="page" class="create-movie">
    <div v-if="showSearchSkeleton" role="status" aria-label="Загрузка">
      <CreateHeading loading />
      <TvdbSearchSkeleton />
    </div>
    <TvdbAdd
      v-if="catalogueEnabled && !showSearchSkeleton"
      v-show="addMode === 'search'"
      :active="addMode === 'search'"
      :user-id="userId"
      :session-revision="mainStore.sessionRevision"
      :is-admin="mainStore.userData?.role === 'ADMIN'"
      @manual="addManually"
      @added="refreshImported"
    >
      <template #heading="{ compact, busy }">
        <CreateHeading
          v-if="addMode === 'search'"
          :compact="compact"
          :disabled="busy"
          @change="changeMode"
        />
      </template>
    </TvdbAdd>
    <CreateSuccess v-if="saved" v-bind="saved" @again="saved = null" />
    <template v-else-if="addMode === 'manual'">
      <CreateHeading
        manual
        :disabled="submitting"
        :offline="!catalogueEnabled"
        @change="changeMode"
      />
      <p v-if="!catalogueEnabled" class="cm-hint cm-offline">
        Поиск TheTVDB недоступен. Заполните карточку вручную.
        <button
          type="button"
          class="cm-link"
          :disabled="submitting || showMinLoading"
          @click="checkAvailability"
        >
          Проверить ещё раз
        </button>
      </p>
    </template>
    <ManualMovieForm
      ref="manual"
      v-show="addMode === 'manual' && !saved"
      :active="addMode === 'manual' && !saved"
      :user-id="userId"
      @saved="showSuccess"
      @submitting="submitting = $event"
    />
  </div>
</template>
<style lang="scss">
@use "@/styles/movie-form" as *;
.create-movie {
  @include movieForm;
  .cm-offline {
    display: flex;
    gap: 0 12px;
    align-items: center;
    flex-wrap: wrap;
    margin-bottom: 12px;
  }
}
</style>
