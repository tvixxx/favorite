<script setup lang="ts">
import ExpandableActors from "@/components/ExpandableActors/ExpandableActors.vue";
import { GenreLabels } from "@/components/Genres/constants/genres.constants";
import {
  defineAsyncComponent,
  computed,
  ref,
  shallowRef,
  watch,
  useTemplateRef,
} from "vue";
import { useMediaQuery } from "@vueuse/core";
import axios from "axios";
import api from "@/services/api";
import { message } from "ant-design-vue";

import FilmPreviewDialog from "./FilmPreviewDialog.vue";
import ConfirmDialog from "@/components/ConfirmDialog/ConfirmDialog.vue";
import ReviewText from "@/components/Reviews/ReviewText.vue";
import BaseIcon from "@/components/BaseIcon/BaseIcon.vue";
import CatalogPreviewHero from "./CatalogPreviewHero.vue";
import SkeletonBar from "@/components/Skeleton/SkeletonBar.vue";
import StateBlock from "@/components/StateBlock/StateBlock.vue";
import { STATE_PRESETS } from "@/components/StateBlock/stateBlockPresets";
import { useRouter } from "vue-router";

import { useMainStore } from "@/state/state";
import { useMoviesStore, useUserMoviesStore } from "@/stores";
import type { Movie } from "@/stores/movies/types";

const MoviePosterEditor = defineAsyncComponent({
  loader: () => import("@/components/ImagePicker/MoviePosterEditor.vue"),
  suspensible: false,
});
const ReportReviewModal = defineAsyncComponent({
  loader: () => import("@/components/Reviews/ReportReviewModal.vue"),
  suspensible: false,
});

const modelValue = defineModel<boolean>({ required: true });
const emit = defineEmits<{ membership: [id: string, added: boolean] }>();

const membership = ref<"checking" | "added" | "missing" | "adding" | "error">(
  "checking"
);
const addedButton = useTemplateRef<HTMLButtonElement>("addedButton");
const isAdding = computed(() => membership.value === "adding");
let membershipRequest: AbortController | undefined;
const isAdded = computed(() => membership.value === "added");
const reportOpen = ref(false);
const posterEditorOpen = ref(false);
const reportedId = ref("");
const isMobile = useMediaQuery("(max-width: 767.98px)");

function report(id: string): void {
  reportedId.value = id;
  reportOpen.value = true;
}

const props = defineProps<{
  movieId: string | null;
  summary?: { title: string; isSerial: boolean };
}>();

const expanded = shallowRef(false);
const addFailed = shallowRef(false);
const removing = shallowRef(false);
const confirmRemove = shallowRef(false);
const compact = computed(() => !!props.summary && !expanded.value);

defineSlots<{
  summary?(props: { movie: Movie | null; loading: boolean }): unknown;
  actions?(props: {
    membership: typeof membership.value;
    loading: boolean;
    addFailed: boolean;
    removing: boolean;
    expand: () => void;
    retry: () => Promise<void>;
    add: () => Promise<void>;
    remove: () => void;
  }): unknown;
}>();

const router = useRouter();
const mainStore = useMainStore();
const moviesStore = useMoviesStore();
const userMoviesStore = useUserMoviesStore();

const userId = computed(() => mainStore.userData?.id ?? "");
const movie = computed<Movie | null>(
  () =>
    (moviesStore.currentMovie?.id === props.movieId || !props.movieId
      ? moviesStore.currentMovie
      : null) ??
    moviesStore.moviesList?.find((item) => item.id === props.movieId) ??
    null
);

const canEditPoster = computed(
  () =>
    !!movie.value &&
    (mainStore.userData?.role === "ADMIN" ||
      (!!userId.value && movie.value.createdById === userId.value))
);

async function reloadPoster(): Promise<void> {
  userMoviesStore.isLoaded = false;
  moviesStore.isMoviesLoaded = false;
  if (props.movieId) await moviesStore.getMovieDetail(props.movieId);
}

const previewReviews = computed(() => {
  const list = movie.value?.reviews ?? [];

  return [...list]
    .sort((a, b) => {
      const ta = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const tb = b.createdAt ? new Date(b.createdAt).getTime() : 0;

      return tb - ta;
    })
    .slice(0, 10);
});

const backLabel = computed(() => {
  if (props.summary) return "К рейтингу";

  return router.currentRoute?.value.query.libActor ? "К актёру" : "К каталогу";
});
const hasActors = computed(() => !!movie.value?.actors?.length);

async function checkMembership(): Promise<void> {
  membershipRequest?.abort();
  addFailed.value = false;

  const id = props.movieId;
  const owner = userId.value;

  if (!modelValue.value || !id || !owner) return;

  const request = new AbortController();

  membershipRequest = request;
  membership.value = "checking";
  try {
    await api.get(`/users/${owner}/movies/${id}`, { signal: request.signal });
    if (!request.signal.aborted) membership.value = "added";
  } catch (error) {
    if (request.signal.aborted) return;
    membership.value =
      axios.isAxiosError(error) && error.response?.status === 404
        ? "missing"
        : "error";
  }
}

watch(
  () => [modelValue.value, props.movieId, userId.value] as const,
  async ([open, id], _previous, cleanup) => {
    cleanup(() => membershipRequest?.abort());
    reportOpen.value = false;
    posterEditorOpen.value = false;
    expanded.value = false;
    confirmRemove.value = false;
    removing.value = false;
    if (!open || !id) {
      return;
    }

    moviesStore.setCurrentMovie(null);
    membership.value = "checking";
    void checkMembership();

    await loadDetail(id);
  },
  { immediate: true }
);

// Повторное открытие того же фильма может опередить завершение записи.
watch(
  () => userMoviesStore.membershipChange,
  (change) => {
    if (
      !change ||
      !modelValue.value ||
      change.userId !== userId.value ||
      change.movieId !== props.movieId ||
      isAdding.value ||
      removing.value
    )
      return;

    membershipRequest?.abort();
    membershipRequest = new AbortController();
    addFailed.value = false;
    membership.value = change.added ? "added" : "missing";
  }
);

watch(
  membership,
  (status, previous) => {
    if (
      status === "added" &&
      previous === "adding" &&
      document.activeElement === document.body
    )
      addedButton.value?.focus({ preventScroll: true });
  },
  { flush: "post" }
);

watch(membership, (status) => {
  if (
    modelValue.value &&
    props.movieId &&
    (status === "added" || status === "missing")
  )
    emit("membership", props.movieId, status === "added");
});

watch(modelValue, (open) => {
  if (!open) {
    moviesStore.setCurrentMovie(null);
  }
});

async function addToCollection(): Promise<void> {
  const mid = props.movieId;
  const owner = userId.value;
  const request = membershipRequest;

  if (
    !mid ||
    !owner ||
    !modelValue.value ||
    !movie.value ||
    membership.value !== "missing" ||
    moviesStore.isMovieLoading ||
    moviesStore.isMovieError
  )
    return;

  addFailed.value = false;
  membership.value = "adding";
  try {
    await userMoviesStore.addUserMovie(owner, mid, {});
    if (request === membershipRequest && !request?.signal.aborted)
      membership.value = "added";
  } catch (error) {
    if (request !== membershipRequest || request?.signal.aborted) return;
    if (axios.isAxiosError(error) && error.response?.status === 409) {
      membership.value = "added";

      return;
    }

    addFailed.value = true;
  } finally {
    if (request === membershipRequest && membership.value === "adding")
      membership.value = "missing";
  }
}

async function loadDetail(id: string): Promise<void> {
  try {
    await moviesStore.getMovieDetail(id);
  } catch {
    if (
      !moviesStore.isMovieError &&
      !props.summary &&
      props.movieId === id &&
      modelValue.value
    )
      message.error("Не удалось загрузить карточку");
  }
}

async function removeFromCollection(): Promise<void> {
  const request = membershipRequest;
  const id = props.movieId;

  if (
    !id ||
    !userId.value ||
    !isAdded.value ||
    removing.value ||
    !confirmRemove.value
  )
    return;
  removing.value = true;
  try {
    await userMoviesStore.removeUserMovie(userId.value, id);
    if (request === membershipRequest && !request?.signal.aborted) {
      membership.value = "missing";
      confirmRemove.value = false;
    }
  } catch {
    if (request === membershipRequest && !request?.signal.aborted)
      message.error("Не удалось удалить из коллекции");
  } finally {
    if (request === membershipRequest) removing.value = false;
  }
}

function openFullPage(): void {
  if (!props.movieId) {
    return;
  }

  modelValue.value = false;
  if (
    router.currentRoute?.value.name === "detail" &&
    router.currentRoute.value.params.id === props.movieId
  )
    return;
  void router.push(`/detail/${props.movieId}`);
}
</script>

<template>
  <FilmPreviewDialog
    v-model="modelValue"
    :compact="compact"
    :label="movie?.title || summary?.title || 'Предпросмотр'"
  >
    <template #default>
      <StateBlock
        v-if="moviesStore.isMovieError"
        class="preview-error"
        compact
        v-bind="STATE_PRESETS.detailError"
        :actions="[
          {
            label: 'Повторить',
            icon: 'ph:arrow-clockwise',
            kind: 'primary',
            onClick: () => {
              if (movieId) {
                void loadDetail(movieId);
              }
            },
          },
        ]"
      />

      <slot
        v-else-if="compact"
        name="summary"
        :movie="movie"
        :loading="moviesStore.isMovieLoading || !movie"
      />

      <div
        v-else-if="moviesStore.isMovieLoading && !movie"
        aria-label="Загрузка карточки"
        aria-busy="true"
      >
        <CatalogPreviewHero :movie="null" loading />
        <div class="sections">
          <div v-for="i in 2" :key="i" class="placeholder" aria-hidden="true">
            <SkeletonBar width="128px" height="22px" />
            <SkeletonBar
              v-for="width in ['100%', '94%', '72%']"
              :key="width"
              :width="width"
              height="17px"
            />
          </div>
        </div>
      </div>
      <div
        v-else-if="movie"
        class="catalog-preview"
        :aria-busy="moviesStore.isMovieLoading"
      >
        <CatalogPreviewHero
          :movie="movie"
          :loading="moviesStore.isMovieLoading"
          :can-edit="canEditPoster"
          @edit="posterEditorOpen = true"
        />
        <div class="sections">
          <div class="overview">
            <section>
              <h3>
                <BaseIcon name="ph:text-align-left" aria-hidden="true" />{{
                  movie.isSerial ? "О сериале" : "О фильме"
                }}
              </h3>
              <p class="catalog-preview__desc">
                {{ movie.description?.trim() || "Описания пока нет." }}
              </p>
              <div
                v-if="
                  movie.isSerial && (movie.seasonCount || movie.episodeCount)
                "
                class="series"
              >
                <span v-if="movie.seasonCount"
                  >Сезонов <b>{{ movie.seasonCount }}</b></span
                >
                <span v-if="movie.episodeCount"
                  >{{
                    movie.contentKind === "TV_SHOW" ? "Выпусков" : "Эпизодов"
                  }}
                  <b>{{ movie.episodeCount }}</b></span
                >
              </div>
              <div v-if="movie.genres?.length" class="genres">
                <span v-for="g in movie.genres" :key="g">{{
                  GenreLabels[g] ?? g
                }}</span>
              </div>
            </section>
            <section v-if="hasActors">
              <h3>
                <BaseIcon name="ph:users" aria-hidden="true" />Актёры
                <small>{{ movie.actors?.length }}</small>
              </h3>
              <ExpandableActors
                :actors="movie.actors ?? []"
                :reset-key="movie.id + ':' + modelValue"
                variant="preview"
                :collapsible="isMobile"
              />
            </section>
          </div>
          <section class="reviews">
            <h3>
              <BaseIcon name="ph:chat-text" aria-hidden="true" />Отзывы
              <small>{{
                (movie._count?.reviews ?? previewReviews.length).toLocaleString(
                  "ru-RU"
                )
              }}</small>
            </h3>
            <p
              v-if="
                (movie._count?.reviews ?? 0) > 10 &&
                previewReviews.length === 10
              "
              class="muted"
            >
              Показаны 10 последних отзывов
            </p>
            <article v-for="rev in previewReviews" :key="rev.id" class="review">
              <div class="review-head">
                <strong
                  ><BaseIcon
                    name="ph:star-fill"
                    :width="15"
                    :height="15"
                    aria-hidden="true"
                  />{{ rev.rate }} <span>/ 10</span></strong
                >
                <button
                  v-if="userId && rev.userId !== userId"
                  type="button"
                  class="report"
                  aria-label="Пожаловаться на отзыв"
                  title="Пожаловаться на отзыв"
                  @click="report(rev.id)"
                >
                  <BaseIcon
                    name="ph:flag-checkered"
                    :width="18"
                    :height="18"
                    aria-hidden="true"
                  />
                </button>
              </div>
              <ReviewText
                class="catalog-preview__review-text"
                :review-id="rev.id"
                :text="rev.text"
                :is-spoiler="rev.isSpoiler"
              />
            </article>
            <p v-if="!previewReviews.length" class="muted">Отзывов пока нет.</p>
          </section>
        </div>
      </div>
    </template>
    <template #footer>
      <template v-if="compact">
        <button
          type="button"
          class="preview-button"
          v-if="moviesStore.isMovieError"
          @click="modelValue = false"
        >
          К рейтингу
        </button>
        <slot
          v-else
          name="actions"
          :membership="membership"
          :loading="moviesStore.isMovieLoading || !movie"
          :addFailed="addFailed"
          :removing="removing"
          :expand="() => (expanded = true)"
          :retry="checkMembership"
          :add="addToCollection"
          :remove="() => (confirmRemove = true)"
        />
      </template>

      <template v-else-if="membership === 'error'">
        <span role="alert" class="alert">Не удалось проверить коллекцию.</span>
        <button
          type="button"
          class="preview-button primary"
          @click="checkMembership"
        >
          Повторить проверку
        </button>
      </template>
      <template v-else-if="isAdded">
        <span class="catalog-preview__added" role="status"
          ><BaseIcon name="ph:check-circle" :width="18" :height="18" />Уже в
          вашей коллекции</span
        >
        <button
          type="button"
          class="preview-button primary"
          ref="addedButton"
          @click="openFullPage"
        >
          Открыть страницу<BaseIcon
            name="ph:arrow-right"
            :width="18"
            :height="18"
          />
        </button>
      </template>
      <template v-else>
        <span v-if="addFailed" class="alert" role="alert"
          >Не удалось добавить в коллекцию</span
        >
        <button
          v-else
          type="button"
          class="preview-button back"
          @click="modelValue = false"
        >
          <BaseIcon name="ph:arrow-left" :width="18" :height="18" />{{
            backLabel
          }}
        </button>
        <button
          class="catalog-preview__cta preview-button primary"
          type="button"
          :disabled="
            membership !== 'missing' ||
            moviesStore.isMovieLoading ||
            !movie ||
            !!moviesStore.isMovieError
          "
          :aria-busy="isAdding || membership === 'checking'"
          @click="addToCollection"
        >
          <BaseIcon
            :name="
              isAdding || membership === 'checking'
                ? 'ph:clock'
                : addFailed
                ? 'ph:arrow-clockwise'
                : 'ph:plus'
            "
            :width="18"
            :height="18"
            aria-hidden="true"
          />
          {{
            membership === "checking"
              ? "Проверяем коллекцию…"
              : isAdding
              ? "Добавляем…"
              : addFailed
              ? "Попробовать снова"
              : "Добавить в мою коллекцию"
          }}
        </button>
      </template>
    </template>
  </FilmPreviewDialog>
  <ConfirmDialog
    v-if="confirmRemove"
    v-model="confirmRemove"
    title="Удалить из коллекции?"
    :subject="summary?.title"
    description="Личная оценка и прогресс просмотра будут удалены. Произведение также исчезнет из всех ваших списков."
    :loading="removing"
    @confirm="removeFromCollection"
  />
  <MoviePosterEditor
    v-if="movie && posterEditorOpen && canEditPoster"
    v-model="posterEditorOpen"
    :movie="movie"
    @saved="reloadPoster"
  />
  <ReportReviewModal
    v-if="reportOpen"
    v-model="reportOpen"
    :review-id="reportedId"
  />
</template>

<style scoped lang="scss">
@use "@/styles/media" as *;

.preview-error {
  padding: 60px var(--preview-pad) 28px;
}
.sections {
  display: grid;
  grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr);
  align-items: start;
  gap: var(--preview-pad);
  padding: var(--preview-gap) var(--preview-pad) var(--preview-pad);
  font: 400 15px/1.58 var(--fv-font-ui);
  overflow-wrap: anywhere;
  > *,
  section {
    min-width: 0;
  }
  h3 {
    display: flex;
    align-items: center;
    gap: 9px;
    color: inherit;
    font: 500 19px/1.25 var(--fv-font-display);
    letter-spacing: -0.025em;
    margin: 0;
    svg {
      flex: none;
    }
  }
  p {
    margin: 0;
  }
  h3 small,
  .genres span {
    font: 500 13px/18px var(--fv-font-ui);
    background: var(--fv-color-bg-secondary);
    color: var(--fv-color-text-primary);
    padding: 4px 10px;
    letter-spacing: 0;
    border-radius: 20px;
    max-width: 100%;
  }
}
.placeholder,
section {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.overview section + section {
  padding-top: 22px;
  margin-top: 22px;
  border-top: 1px solid var(--fv-color-border);
}
.catalog-preview__desc {
  white-space: pre-line;
}
.genres,
.series {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.series {
  gap: 6px 16px;
  font-size: 14px;
  color: var(--fv-color-text-secondary);
  b {
    color: var(--fv-color-text-primary);
  }
}
.muted {
  font-size: 14px;
  color: var(--fv-color-text-secondary);
}
.reviews {
  border-left: 1px solid var(--fv-color-border);
  padding-left: var(--preview-gap);
}
.review {
  font-size: 14px;
  + .review {
    border-top: 1px solid var(--fv-color-border);
    padding-top: 12px;
  }
  :deep(.review-text__warning) {
    justify-content: space-between;
  }
}
.review-head,
strong,
.report,
.catalog-preview__added,
.preview-button {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}
.review-head {
  display: flex;
  justify-content: space-between;
  min-height: 36px;
  strong {
    font-size: 16px;
    gap: 5px;
  }
  strong svg {
    color: var(--fv-color-warning);
  }
  strong span {
    font-weight: 400;
    font-size: 13px;
    color: var(--fv-color-text-secondary);
  }
}
.report,
.preview-button {
  justify-content: center;
  cursor: pointer;
  background: transparent;
  color: var(--fv-color-text-secondary);
  border: 0;
  border-radius: 999px;
  min-height: var(--preview-action);
  font: 500 14px/20px var(--fv-font-ui);
  padding: 6px 10px;
  &:disabled {
    opacity: 0.6;
    cursor: default;
  }
  &:focus-visible {
    outline: 2px solid var(--fv-color-accent);
    outline-offset: 2px;
  }
  @include mediaHover {
    &:enabled:hover {
      background: var(--fv-color-bg-hover);
      color: var(--fv-color-text-primary);
    }
  }
}
.report {
  padding: 0;
  width: var(--preview-action);
}
.primary {
  background: var(--fv-color-brand-button);
  color: white;
  padding-inline: 16px;
  font-weight: 700;
  @include mediaHover {
    &:enabled:hover {
      background: var(--fv-color-brand-button);
      color: white;
      filter: brightness(0.93);
    }
  }
  &:enabled:active {
    filter: brightness(0.86);
  }
}
.catalog-preview__added,
.alert {
  font: 500 14px/20px var(--fv-font-ui);
}
.catalog-preview__added svg {
  color: color-mix(
    in srgb,
    var(--fv-color-positive) 65%,
    var(--fv-color-text-primary)
  );
}
.alert {
  color: color-mix(
    in srgb,
    var(--fv-color-negative) 65%,
    var(--fv-color-text-primary)
  );
}
@include mediaMax($tablet - 0.02px) {
  .sections {
    grid-template-columns: minmax(0, 1fr);
    gap: 18px;
    h3 {
      font-size: 17px;
    }
  }
  .reviews {
    padding: 18px 0 0;
    border: 0;
    border-top: 1px solid var(--fv-color-border);
  }
  .overview section + section {
    padding-top: 18px;
    margin-top: 18px;
  }
  .back {
    display: none;
  }
  .primary {
    width: 100%;
    padding-inline: 8px;
  }
}
</style>
