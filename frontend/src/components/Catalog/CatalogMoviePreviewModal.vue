<script setup lang="ts">
import ExpandableActors from "@/components/ExpandableActors/ExpandableActors.vue";
import SectionHeading from "@/components/SectionHeading/SectionHeading.vue";
import { defineAsyncComponent, computed, ref, shallowRef, watch } from "vue";
import { useMediaQuery } from "@vueuse/core";
import axios from "axios";
import api from "@/services/api";
import { Menu as AMenu, MenuItem as AMenuItem, message } from "ant-design-vue";

import BaseModal from "@/components/BaseModal/BaseModal.vue";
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
    moviesStore.currentMovie ??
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

    if (compact.value) addFailed.value = true;
    else message.error("Не удалось добавить в коллекцию");
  } finally {
    if (request === membershipRequest && membership.value === "adding")
      membership.value = "missing";
  }
}

async function loadDetail(id: string): Promise<void> {
  try {
    await moviesStore.getMovieDetail(id);
  } catch {
    if (!props.summary && props.movieId === id && modelValue.value)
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
  void router.push(`/detail/${props.movieId}`);
}
</script>

<template>
  <BaseModal
    v-model="modelValue"
    layout="quick"
    :class="{ 'ranking-preview': compact }"
  >
    <template #title>
      <template v-if="compact">{{
        moviesStore.isMovieLoading
          ? "Загружаем карточку"
          : summary?.isSerial
          ? "О сериале"
          : "О фильме"
      }}</template>
      <template v-else>{{ movie?.title ?? "Фильм" }}</template>
    </template>

    <template #body>
      <StateBlock
        v-if="moviesStore.isMovieError"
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
        class="catalog-preview"
        aria-label="Загрузка карточки"
        aria-busy="true"
      >
        <CatalogPreviewHero :movie="null" loading />
        <div
          class="catalog-preview__section catalog-preview__placeholder"
          aria-hidden="true"
        >
          <SkeletonBar width="110px" height="20px" /><SkeletonBar
            v-for="width in ['100%', '96%', '90%', '65%']"
            :key="width"
            :width="width"
            height="18px"
            radius="5px"
          />
        </div>
        <div
          class="catalog-preview__section catalog-preview__placeholder"
          aria-hidden="true"
        >
          <SkeletonBar width="80px" height="20px" />
          <div class="catalog-preview__actors">
            <SkeletonBar
              v-for="index in 3"
              :key="index"
              width="130px"
              height="44px"
              radius="999px"
            />
          </div>
        </div>
        <div class="catalog-preview__section" aria-hidden="true">
          <SkeletonBar width="90px" height="20px" />
          <div class="catalog-preview__empty">
            <SkeletonBar width="40px" height="40px" circle /><SkeletonBar
              width="130px"
              height="18px"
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
        />
        <a-button
          v-if="canEditPoster"
          class="catalog-preview__edit-poster"
          :disabled="moviesStore.isMovieLoading"
          @click="posterEditorOpen = true"
        >
          Изменить постер
        </a-button>

        <div v-if="movie.description?.trim()" class="catalog-preview__section">
          <SectionHeading
            compact
            tag="h3"
            class="catalog-preview__section-title"
            title="Описание"
            icon="ph:text-align-left"
          />
          <p class="catalog-preview__desc">{{ movie.description }}</p>
        </div>

        <div v-if="hasActors" class="catalog-preview__section">
          <SectionHeading
            compact
            tag="h3"
            class="catalog-preview__section-title"
            title="Актёры"
            icon="ph:users-three"
          />
          <ExpandableActors
            :actors="movie.actors ?? []"
            :reset-key="movie.id + ':' + modelValue"
            variant="preview"
            :collapsible="isMobile"
          />
        </div>

        <div class="catalog-preview__section">
          <SectionHeading
            compact
            tag="h3"
            class="catalog-preview__section-title"
            title="Отзывы"
            icon="ph:chat-text"
            :count="movie._count?.reviews"
          />

          <div v-if="previewReviews.length" class="catalog-preview__reviews">
            <article
              v-for="rev in previewReviews"
              :key="rev.id"
              class="catalog-preview__review"
            >
              <div class="catalog-preview__review-head">
                <span class="catalog-preview__review-rate"
                  >{{ rev.rate }}/10</span
                >
                <a-dropdown
                  v-if="userId && rev.userId !== userId"
                  :trigger="['click']"
                >
                  <a-button type="text" aria-label="Действия с отзывом"
                    ><BaseIcon name="ph:dots-three" :width="24" :height="24"
                  /></a-button>
                  <template #overlay
                    ><a-menu
                      ><a-menu-item key="report" @click="report(rev.id)"
                        >Пожаловаться</a-menu-item
                      ></a-menu
                    ></template
                  >
                </a-dropdown>
              </div>
              <ReviewText
                class="catalog-preview__review-text"
                :review-id="rev.id"
                :text="rev.text"
                :is-spoiler="rev.isSpoiler"
              />
            </article>
          </div>

          <div v-else class="catalog-preview__empty">
            <BaseIcon name="ph:chat-text" :width="40" :height="40" />
            <p>Отзывов пока нет.</p>
          </div>
        </div>
      </div>
    </template>

    <template #footer>
      <template v-if="compact">
        <a-button v-if="moviesStore.isMovieError" @click="modelValue = false"
          >К рейтингу</a-button
        >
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
        <span role="alert">Не удалось проверить коллекцию.</span>
        <a-button @click="checkMembership">Повторить проверку</a-button>
      </template>
      <template v-else-if="isAdded">
        <span class="catalog-preview__added">
          <BaseIcon name="ph:check-circle" :width="19" :height="19" />
          Уже в вашей коллекции
        </span>
        <a-button size="large" @click="openFullPage">Открыть страницу</a-button>
      </template>
      <a-button
        v-else
        type="primary"
        size="large"
        class="catalog-preview__cta"
        :loading="isAdding || membership === 'checking'"
        :disabled="
          membership !== 'missing' ||
          isAdding ||
          moviesStore.isMovieLoading ||
          !movie ||
          !!moviesStore.isMovieError
        "
        @click="addToCollection"
      >
        <BaseIcon name="ph:plus-circle" :width="19" :height="19" />
        {{
          membership === "checking"
            ? "Проверяем коллекцию…"
            : "Добавить в мою коллекцию"
        }}
      </a-button>
    </template>
  </BaseModal>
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

:global(.modal.modal--quick.ranking-preview) {
  max-width: min(94vw, 680px);
  height: 600px;
}

@include mediaMax($tablet - 0.02px) {
  :global(.modal.modal--quick.ranking-preview) {
    max-width: 520px;
    height: 540px;
  }
}

.catalog-preview {
  padding-bottom: 24px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.catalog-preview__placeholder {
  display: grid;
  gap: 8px;
}

.catalog-preview__added {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  margin-right: auto;
  color: var(--fv-color-positive);
  font-size: 15px;
  font-weight: 500;
}

// На мобиле CTA во всю ширину, высота как у остальных действий формы.
@include mediaMax($tablet - 0.02px) {
  .catalog-preview__added {
    width: 100%;
    justify-content: center;
    flex-wrap: wrap;
  }
  .catalog-preview__cta {
    width: 100%;
    min-height: 44px;
    font-size: 14px;
  }
}

.catalog-preview__section {
  padding: 13px 15px;
  border-radius: 14px;
  background: var(--fv-color-bg-secondary);
}

.catalog-preview__section-title {
  margin: 0 0 6px;
}

.catalog-preview__count {
  margin-left: auto;
  font-size: 0.85rem;
  font-weight: 500;
  padding: 0.1rem 0.5rem;
  border-radius: 999px;
  background: var(--fv-color-bg-primary);
  border: 1px solid var(--fv-color-border);
  color: var(--fv-color-text-secondary);
}

.catalog-preview__desc {
  margin: 0;
  font-size: 14px;
  line-height: 1.55;
  color: var(--fv-color-text-primary);
  white-space: pre-wrap;
}

.catalog-preview__actors {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.catalog-preview__reviews {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.catalog-preview__review {
  padding: 0.65rem 0.85rem;
  border-radius: var(--fv-radius-sm);
  background: var(--fv-color-bg-primary);
  border: 1px solid var(--fv-color-border);
}

.catalog-preview__review-head {
  margin-bottom: 0.35rem;
}

.catalog-preview__review-rate {
  font-size: 0.85rem;
  font-weight: 500;
  color: var(--fv-color-accent);
}

.catalog-preview__review-text {
  margin: 0;
  font-size: 0.92rem;
  line-height: 1.45;
  color: var(--fv-color-text-primary);
}

.catalog-preview__empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  padding: 1.25rem;
  text-align: center;
  color: var(--fv-color-text-secondary);
  font-size: 0.95rem;

  svg {
    opacity: 0.45;
  }
}
</style>
