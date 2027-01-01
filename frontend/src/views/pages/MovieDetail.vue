<script setup lang="ts">
import MovieDetailHero from "@/components/MovieDetail/MovieDetailHero.vue";
import MovieDetailActions from "@/components/MovieDetail/MovieDetailActions.vue";
import MovieProgressSection from "@/components/MovieProgress/MovieProgressSection.vue";
import { useMovieProgress } from "@/composable/useMovieProgress";
import ExpandableActors from "@/components/ExpandableActors/ExpandableActors.vue";
import AddMovieToListModal from "@/components/UserLists/AddMovieToListModal.vue";
import SectionHeading from "@/components/SectionHeading/SectionHeading.vue";
import {
  defineAsyncComponent,
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
  useTemplateRef,
} from "vue";
import { useMediaQuery } from "@vueuse/core";
import { useRoute, useRouter } from "vue-router";
import type { RouteLocationRaw } from "vue-router";
import { message } from "ant-design-vue";

import { useMainStore } from "@/state/state";
import { useUserMoviesStore } from "@/stores";
import { formatYear } from "@/utils";
import { useDateTime } from "@/composable/useDateTime";
import MoviePoster from "@/components/MoviePoster/MoviePoster.vue";
import { GenreLabels } from "@/components/Genres/constants/genres.constants";
import { MOVIES_ENDPOINTS } from "@/constants";
import { isSuccessStatus } from "@/utils";
import { originFor } from "@/router/gridHistory";
import { useNavigateBack } from "@/composable/useNavigateBack";
import { createRequestGuard } from "@/utils/requestGuard";
import { FETCH_METHOD, useFetch } from "@/composable";

import BaseIcon from "@/components/BaseIcon/BaseIcon.vue";
import StateBlock from "@/components/StateBlock/StateBlock.vue";
import { STATE_PRESETS } from "@/components/StateBlock/stateBlockPresets";
import DetailSkeleton from "@/components/Skeleton/DetailSkeleton.vue";
import { getLayouts } from "@/utils/userPreferences";
import type { UserMovie } from "@/stores";
import RowsSkeleton from "@/components/Skeleton/RowsSkeleton.vue";
import { useReviews } from "@/composable/useReviews";
import RateMovieModal from "@/components/RateMovieModal/RateMovieModal.vue";
import WatchDiary from "@/components/WatchDiary/WatchDiary.vue";
import { toDiaryMovie } from "@/services/watch-diary-api";
import { contentTypeLabel, type ContentKind } from "@/utils/content-kind";
import type { ImageSelection } from "@/services/media";
import CatalogMoviePreviewModal from "@/components/Catalog/CatalogMoviePreviewModal.vue";

const MoviePosterEditor = defineAsyncComponent({
  loader: () => import("@/components/ImagePicker/MoviePosterEditor.vue"),
  suspensible: false,
});
const ContentTypeEditor = defineAsyncComponent({
  loader: () => import("@/components/ContentType/ContentTypeEditor.vue"),
  suspensible: false,
});

const ReviewsWidget = defineAsyncComponent({
  loader: () => import("@/components/Reviews/ReviewsWidget.vue"),
  loadingComponent: RowsSkeleton,
  delay: 80,
  suspensible: false,
});

const mainStore = useMainStore();
const { formatDate } = useDateTime();
const userMoviesStore = useUserMoviesStore();
const router = useRouter();
const route = useRoute();
const { navigateBack } = useNavigateBack();

const origin = computed(() => originFor(router, mainStore));
const detailBackFallback = computed((): RouteLocationRaw => {
  if (origin.value) return origin.value.path;

  const raw = route.query.libActor;
  const actorId =
    typeof raw === "string"
      ? raw
      : Array.isArray(raw) && typeof raw[0] === "string"
      ? raw[0]
      : "";

  if (actorId) {
    return { path: `/library/actors/${actorId}` };
  }

  return { path: "/library/collection" };
});

const crumbParentLabel = computed(
  () =>
    origin.value?.label ?? (route.query.libActor ? "Актёры" : "Моя коллекция")
);

const goToCrumbParent = (): void => {
  if (origin.value && window.history.state?.back === origin.value.path)
    router.back();
  else void router.push(detailBackFallback.value);
};

const goToActor = (actorId: string): void => {
  router.push({ name: "library-actor", params: { actorId } });
};

const isMobile = useMediaQuery("(max-width: 767.98px)");

type DetailTab = "overview" | "progress" | "reviews";

const activeTab = ref<DetailTab>("overview");

const { totalReviews, loadedMovieId } = useReviews();

const detailTabs = computed<
  Array<{ key: DetailTab; label: string; count: number }>
>(() => {
  const tabs: Array<{ key: DetailTab; label: string; count: number }> = [
    { key: "overview", label: "Обзор", count: 0 },
  ];

  if (hasSerialProgress.value) {
    tabs.push({ key: "progress", label: "Прогресс", count: 0 });
  }

  const count =
    movie.value?._count?.reviews ??
    (loadedMovieId?.value === currentMovieId.value ? totalReviews.value : 0);

  tabs.push({ key: "reviews", label: "Отзывы", count });

  return tabs;
});

const effectiveTab = computed<DetailTab>(() =>
  detailTabs.value.some((tab) => tab.key === activeTab.value)
    ? activeTab.value
    : "overview"
);

const showTab = (tab: DetailTab): boolean =>
  !isMobile.value || effectiveTab.value === tab;

interface SimilarMovie {
  contentKind?: ContentKind | null;
  movieId: string;
  title: string;
  isSerial: boolean;
  publishDate: string | null;
  posterUrl: string | null;
}

const similarMovies = ref<SimilarMovie[]>([]);
const similarRequests = createRequestGuard();

const loadSimilar = async (movieId: string): Promise<void> => {
  const isCurrent = similarRequests.begin();

  try {
    const { data, status } = await useFetch<SimilarMovie[]>(
      `${MOVIES_ENDPOINTS}/${movieId}/similar?limit=4`,
      { method: FETCH_METHOD.get }
    );

    if (isCurrent()) {
      similarMovies.value = isSuccessStatus(status) ? data ?? [] : [];
    }
  } catch {
    if (isCurrent()) {
      similarMovies.value = [];
    }
  }
};

const openSimilar = (movieId: string): void => {
  router.push({ name: "detail", params: { id: movieId } });
};

const isRateModalVisible = ref(false);

const onRateSaved = (updated: UserMovie): void => {
  currentUserMovie.value = updated;
};

const currentMovieId = computed<string | null>(() => {
  const raw = route.params.id;

  return typeof raw === "string" && raw ? raw : null;
});
const userId = computed(() => mainStore.userData?.id || "");

const isLoading = ref(false);
const listMode = computed(() => getLayouts(mainStore.userData).listAddMode);
const inlineLists = useTemplateRef<HTMLDivElement>("inlineLists");
const isError = ref<string | null>(null);
const currentUserMovie = ref<UserMovie | null>(null);
const progress = useMovieProgress(currentUserMovie, userId);
const { isEditingProgress, isProgressSaving, watchStatusModel } = progress;
const catalogPreviewId = ref<string | null>(null);
const catalogPreviewOpen = ref(false);
const isListsModalVisible = ref(false);
const listCount = ref<number | null>(null);
const detailRequests = createRequestGuard();

const loadDetail = async (): Promise<void> => {
  const movieId = currentMovieId.value;

  if (!mainStore.isLoggedIn || !userId.value || !movieId) {
    return;
  }

  const isCurrent = detailRequests.begin();

  isError.value = null;

  const cached = userMoviesStore.userMovies.find(
    (um) => um.movieId === movieId
  );

  if (cached) {
    currentUserMovie.value = cached;
  }

  isLoading.value = !cached;

  try {
    const loaded = await userMoviesStore.fetchUserMovieById(
      userId.value,
      movieId
    );

    if (!isCurrent()) {
      return;
    }

    if (loaded) {
      currentUserMovie.value = loaded;
      catalogPreviewId.value = null;
      catalogPreviewOpen.value = false;
    } else {
      currentUserMovie.value = null;
      catalogPreviewId.value = movieId;
      catalogPreviewOpen.value = true;
    }
  } catch {
    if (!isCurrent()) {
      return;
    }

    if (!cached) {
      message.error("Не удалось загрузить фильм");
      isError.value = "Не удалось загрузить фильм";
    }
  } finally {
    if (isCurrent()) {
      isLoading.value = false;
    }
  }

  void loadSimilar(movieId);
};

onMounted(loadDetail);

onBeforeUnmount(() => {
  detailRequests.invalidate();
  similarRequests.invalidate();
  currentUserMovie.value = null;
});

watch(catalogPreviewOpen, async (open) => {
  const id = catalogPreviewId.value;

  if (open || !id || id !== currentMovieId.value) {
    return;
  }

  catalogPreviewId.value = null;

  const isCurrent = detailRequests.begin();

  isLoading.value = true;
  try {
    const own = await userMoviesStore.fetchUserMovieById(userId.value, id);

    if (!isCurrent()) return;
    if (own) {
      currentUserMovie.value = own;
      void loadSimilar(id);
    } else {
      const actorId = route.query.libActor;

      void router.replace(
        typeof actorId === "string"
          ? `/library/actors/${actorId}`
          : "/library/catalog"
      );
    }
  } catch {
    if (isCurrent()) isError.value = "Не удалось проверить коллекцию";
  } finally {
    if (isCurrent()) isLoading.value = false;
  }
});

watch(currentMovieId, (next, prev) => {
  if (!next || next === prev) {
    return;
  }

  currentUserMovie.value = null;
  catalogPreviewId.value = null;
  catalogPreviewOpen.value = false;
  similarMovies.value = [];
  isListsModalVisible.value = false;
  listCount.value = null;
  similarRequests.invalidate();
  activeTab.value = "overview";
  isEditingProgress.value = false;
  void loadDetail();
});

const movie = computed(() => currentUserMovie.value?.movie);
// Однажды открытую форму не демонтируем при смене вкладки — в ней может оставаться черновик.
const reviewsFor = computed<string | null>((previous) => {
  const id = currentMovieId.value;

  return id && (id === previous || showTab("reviews")) ? id : null;
});
const diaryMovie = computed(() =>
  movie.value ? toDiaryMovie(movie.value) : undefined
);
const posterEditorOpen = ref(false);
const typeEditorOpen = ref(false);

async function onTypeSaved(): Promise<void> {
  userMoviesStore.isLoaded = false;
  await loadDetail();
}

const canEditPoster = computed(
  () =>
    mainStore.userData?.role === "ADMIN" ||
    (!!movie.value?.createdById &&
      movie.value.createdById === mainStore.userData?.id)
);

watch(currentMovieId, () => {
  posterEditorOpen.value = false;
  typeEditorOpen.value = false;
});

function onPosterSaved(selection: ImageSelection | null): void {
  if (!currentUserMovie.value) {
    return;
  }

  const updatedMovie = {
    ...currentUserMovie.value.movie,
    imageUrl: selection?.url ?? "",
    imageThumbnailUrl: selection?.thumbnailUrl ?? undefined,
    posterAssetId: selection?.assetId ?? null,
  };

  currentUserMovie.value = { ...currentUserMovie.value, movie: updatedMovie };
  userMoviesStore.userMovies = userMoviesStore.userMovies.map((item) =>
    item.movieId === updatedMovie.id ? { ...item, movie: updatedMovie } : item
  );
}

const reviewsSection = useTemplateRef<HTMLElement>("reviewsSection");

async function openReviews(): Promise<void> {
  activeTab.value = "reviews";
  await nextTick();
  reviewsSection.value?.scrollIntoView?.({ block: "start" });
  reviewsSection.value?.focus({ preventScroll: true });
}

const toggleFavorite = async () => {
  if (!currentUserMovie.value) {
    return;
  }

  try {
    const newValue = !currentUserMovie.value.isFavorite;

    await userMoviesStore.updateUserMovie(
      userId.value,
      currentUserMovie.value.movieId,
      {
        isFavorite: newValue,
      }
    );

    currentUserMovie.value = {
      ...currentUserMovie.value,
      isFavorite: newValue,
    };

    message.success(
      newValue
        ? `"${movie.value?.title}" добавлен в избранное`
        : `"${movie.value?.title}" убран из избранного`
    );
  } catch {
    message.error("Не удалось обновить избранное");
  }
};

const toggleSeeLater = async () => {
  if (!currentUserMovie.value) {
    return;
  }

  const newValue = !currentUserMovie.value.seeLater;

  try {
    await userMoviesStore.updateUserMovie(
      userId.value,
      currentUserMovie.value.movieId,
      {
        seeLater: newValue,
      }
    );

    currentUserMovie.value = { ...currentUserMovie.value, seeLater: newValue };

    message.success(
      newValue
        ? `${movie.value?.title} добавлен в «Смотреть позже»`
        : `${movie.value?.title} убран из «Смотреть позже»`
    );
  } catch {
    message.error("Не удалось обновить статус");
  }
};

const hasSerialProgress = computed(() => !!movie.value?.isSerial);

const openListsModal = (): void => {
  if (!userId.value) {
    return;
  }

  isListsModalVisible.value = true;
  if (listMode.value === "INLINE") {
    activeTab.value = "overview";
    void nextTick(() => {
      inlineLists.value?.focus({ preventScroll: true });
      inlineLists.value?.scrollIntoView?.({ block: "start" });
    });
  }
};

watch(
  [
    () => route.query.openLists,
    () => currentUserMovie.value?.movieId,
    isLoading,
  ],
  async ([requested, id, loading]) => {
    if (requested !== "1" || !id || id !== currentMovieId.value || loading)
      return;

    const query = { ...route.query };

    delete query.openLists;
    await router.replace({ query });
    if (id === currentUserMovie.value?.movieId) openListsModal();
  },
  { flush: "post" }
);
</script>

<template>
  <div class="movie-detail">
    <div class="movie-detail__content">
      <nav class="detail-tools" aria-label="Навигация">
        <button
          type="button"
          class="detail-tools__back"
          @click="goToCrumbParent"
        >
          <BaseIcon name="ph:arrow-left" :width="18" :height="18" />
          {{ crumbParentLabel }}
        </button>
        <div
          v-if="movie && canEditPoster && !isLoading && !isError"
          class="detail-tools__edit"
        >
          <button
            type="button"
            class="detail-action"
            aria-label="Изменить постер"
            @click="posterEditorOpen = true"
          >
            <BaseIcon name="ph:image" :width="18" :height="18" />Постер
          </button>
          <button
            type="button"
            class="detail-action"
            :aria-label="'Изменить тип: ' + contentTypeLabel(movie)"
            @click="typeEditorOpen = true"
          >
            <BaseIcon name="ph:pencil-simple" :width="18" :height="18" />Тип
          </button>
        </div>
      </nav>

      <StateBlock
        v-if="isError"
        v-bind="STATE_PRESETS.detailError"
        :actions="[
          {
            label: 'Повторить',
            icon: 'ph:arrow-clockwise',
            kind: 'primary',
            onClick: loadDetail,
          },
          {
            label: 'Назад',
            icon: 'ph:arrow-left',
            kind: 'ghost',
            onClick: () => navigateBack({ fallback: detailBackFallback }),
          },
        ]"
      />

      <DetailSkeleton v-else-if="isLoading" layout="page" />

      <template v-else-if="currentUserMovie && movie">
        <MovieDetailHero
          :key="movie.id + ':' + movie.imageUrl"
          :movie="movie"
          :personal-rate="currentUserMovie.personalRate"
          @rate="isRateModalVisible = true"
          @reviews="openReviews"
        />
        <MovieDetailActions
          v-model="watchStatusModel"
          :entry="currentUserMovie"
          :list-count="listCount"
          :saving="isProgressSaving"
          @rate="isRateModalVisible = true"
          @lists="openListsModal"
          @favorite="toggleFavorite"
          @later="toggleSeeLater"
        />

        <div
          v-if="isMobile"
          class="detail-tabs"
          role="tablist"
          aria-label="Разделы карточки"
        >
          <button
            v-for="tab in detailTabs"
            :key="tab.key"
            type="button"
            role="tab"
            class="detail-tabs__btn"
            :class="{ 'detail-tabs__btn--on': effectiveTab === tab.key }"
            :aria-selected="effectiveTab === tab.key"
            :aria-label="tab.count ? tab.label + ' ' + tab.count : tab.label"
            @click="activeTab = tab.key"
          >
            {{ tab.label }}
            <span v-if="tab.count" class="detail-tabs__count">
              {{ tab.count > 99 ? "99+" : tab.count }}
            </span>
          </button>
        </div>

        <div class="detail-grid">
          <div class="detail-column">
            <section v-show="showTab('overview')" class="detail-section">
              <SectionHeading
                class="detail-section__title"
                :title="
                  movie.descriptionLanguage === 'en'
                    ? 'Описание на английском'
                    : movie.isSerial
                    ? 'О сериале'
                    : 'О фильме'
                "
                icon="ph:text-align-left"
              />
              <p class="detail-section__text">
                {{ movie.description || "Описания пока нет." }}
              </p>
              <div v-if="movie.genres?.length" class="detail-genres">
                <span v-for="g in movie.genres" :key="g">{{
                  GenreLabels[g] ?? g
                }}</span>
              </div>
              <div
                v-if="currentUserMovie.addedAt || movie.tvdbId"
                class="detail-section__footer"
              >
                <span v-if="currentUserMovie.addedAt"
                  >Добавлено {{ formatDate(currentUserMovie.addedAt) }}</span
                >
                <a
                  v-if="movie.tvdbId"
                  href="https://thetvdb.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Источник описания TheTVDB"
                  >TheTVDB<BaseIcon
                    name="ph:arrow-up-right"
                    :width="15"
                    :height="15"
                /></a>
              </div>
            </section>
            <div
              v-if="listMode === 'INLINE'"
              v-show="isListsModalVisible && showTab('overview')"
              ref="inlineLists"
              tabindex="-1"
            >
              <AddMovieToListModal
                v-model="isListsModalVisible"
                :mode="listMode"
                :user-id="userId"
                :movie-id="currentUserMovie.movieId"
                :movie="movie"
                @membership-count="listCount = $event"
              />
            </div>
            <div
              v-if="movie.actors?.length"
              v-show="showTab('overview')"
              class="detail-section"
            >
              <SectionHeading
                class="detail-section__title"
                title="Актёры"
                icon="ph:users-three"
              />
              <ExpandableActors
                :actors="movie.actors ?? []"
                :reset-key="movie.id"
                variant="detail"
                @select="goToActor"
              />
            </div>
            <section
              v-show="showTab('reviews')"
              ref="reviewsSection"
              class="movie-detail__review-widget"
              aria-label="Отзывы"
              tabindex="-1"
            >
              <ReviewsWidget
                v-if="reviewsFor && currentMovieId"
                :movie-id="currentMovieId"
                :count="movie._count?.reviews"
                @changed="loadDetail"
              />
            </section>
          </div>
          <div class="detail-column">
            <MovieProgressSection
              v-if="hasSerialProgress"
              v-show="showTab('progress')"
              :progress="progress"
            />
            <WatchDiary
              v-if="diaryMovie"
              v-show="showTab('overview')"
              :key="diaryMovie.id"
              class="detail-section"
              compact
              :movie="diaryMovie"
              @collection-updated="onTypeSaved"
            />
            <div
              v-if="similarMovies.length && showTab('overview')"
              class="detail-section detail-section--similar"
            >
              <SectionHeading
                class="detail-section__title"
                title="Похожее из вашей коллекции"
                icon="ph:squares-four"
              />
              <div class="similar-grid">
                <button
                  v-for="item in similarMovies"
                  :key="item.movieId"
                  type="button"
                  class="similar-card"
                  @click="openSimilar(item.movieId)"
                >
                  <span class="similar-card__poster">
                    <MoviePoster
                      :src="item.posterUrl"
                      thumbnail
                      :seed="item.movieId"
                      :title="item.title"
                      :alt="item.title"
                      loading="lazy"
                    />
                  </span>
                  <span class="similar-card__title">{{ item.title }}</span>
                  <span class="similar-card__meta">
                    <span v-if="item.publishDate">{{
                      formatYear(item.publishDate)
                    }}</span>
                    <span>{{ contentTypeLabel(item) }}</span>
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </template>
    </div>
  </div>

  <CatalogMoviePreviewModal
    v-if="catalogPreviewId"
    v-model="catalogPreviewOpen"
    :movie-id="catalogPreviewId"
  />

  <ContentTypeEditor
    v-if="movie && typeEditorOpen && canEditPoster"
    v-model="typeEditorOpen"
    :movie="movie"
    @saved="onTypeSaved"
  />

  <MoviePosterEditor
    v-if="movie && posterEditorOpen"
    v-model="posterEditorOpen"
    :movie="movie"
    @saved="onPosterSaved"
  />

  <RateMovieModal
    v-if="currentMovieId && movie"
    v-model="isRateModalVisible"
    :movie-id="currentMovieId"
    :title="movie.title"
    :year="movie.publishDate ? formatYear(movie.publishDate) : ''"
    :kind="contentTypeLabel(movie)"
    :poster-url="movie.imageUrl"
    :personal-rate="currentUserMovie?.personalRate"
    @saved="onRateSaved"
  />

  <AddMovieToListModal
    v-if="listMode !== 'INLINE'"
    :mode="listMode"
    :movie="movie"
    v-model="isListsModalVisible"
    :user-id="userId"
    :movie-id="currentUserMovie?.movieId ?? null"
    @membership-count="listCount = $event"
  />
</template>

<style scoped lang="scss">
@use "@/styles/media" as *;
@use "@/styles/layout" as *;
@use "@/components/MovieDetail/action" as *;

.movie-detail {
  @include pageShell(40px);
  --detail-gap: 16px;
  --detail-padding: 22px 24px;
  --detail-action-height: 40px;
  --detail-poster-width: 144px;
  --detail-hero-padding: 32px;
  --detail-side-width: 356px;
  --detail-scroll-offset: calc(var(--fv-topbar-height) + 88px);
  text-align: left;
  overflow-wrap: anywhere;

  &__content {
    @include pageContentContainer;
    align-items: stretch;
  }

  :deep(.section-heading__title) {
    gap: 9px;
    font: 500 18px/24px var(--fv-font-display);
    letter-spacing: -0.35px;

    svg {
      width: 20px;
      height: 20px;
      color: inherit;
    }
  }

  @include mediaMax(1099px) {
    --detail-side-width: 322px;
  }

  @include mediaMax($desktopXS - 0.02px) {
    --detail-side-width: 284px;
    --detail-padding: 18px;
    --detail-hero-padding: 24px;
    --detail-poster-width: 132px;
  }

  @include mediaMax($tablet - 0.02px) {
    --detail-gap: 12px;
    --detail-action-height: 44px;
    --detail-padding: 18px 16px;
    --detail-poster-width: clamp(88px, 24vw, 128px);
    --detail-hero-padding: 20px;
    --detail-scroll-offset: calc(var(--fv-topbar-height) + 60px);
    padding-bottom: calc(92px + env(safe-area-inset-bottom, 0px));

    :deep(.section-heading__title) {
      font-size: 17px;
    }
  }

  @include mediaMax(540px) {
    --detail-poster-width: clamp(78px, 24vw, 114px);
    --detail-hero-padding: 16px;
  }

  @include mediaMax(374px) {
    --detail-hero-padding: 14px;
  }
}

.detail-tools {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 6px;
  margin: 9px 0;

  .detail-action {
    @include detailAction;
  }

  &__back {
    display: flex;
    align-items: center;
    gap: 6px;
    min-height: var(--detail-action-height);
    padding: 0;
    border: none;
    background: none;
    color: var(--fv-color-text-secondary);
    font: 500 14px/20px var(--fv-font-ui);
    cursor: pointer;

    &:hover {
      color: var(--fv-color-text-primary);
    }
  }

  &__edit {
    display: flex;
    gap: 8px;
  }

  @include mediaMax($tablet - 0.02px) {
    margin: 2px 0;

    .detail-action {
      padding-inline: 10px;
      gap: 4px;
    }
  }

  @include mediaMax(374px) {
    &__edit {
      gap: 4px;
    }

    &__back,
    .detail-action {
      gap: 3px;
      font-size: 13px;
    }

    .detail-action {
      padding-inline: 6px;
    }
  }
}

.detail-tabs {
  display: flex;
  margin-top: var(--detail-gap);
  padding: 4px;
  border-radius: 999px;
  background: var(--fv-color-bg-primary);
  position: sticky;
  top: var(--fv-topbar-height);
  z-index: 4;

  &__btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 4px;
    flex: 1;
    min-width: 0;
    min-height: 40px;
    padding: 0 4px;
    white-space: nowrap;
    border: none;
    border-radius: 999px;
    color: var(--fv-color-text-secondary);
    background: transparent;
    font: 500 14px/18px var(--fv-font-ui);
    cursor: pointer;

    &--on {
      color: var(--fv-color-bg-primary);
      background: var(--fv-color-text-primary);
      font-weight: 700;
    }

    @include mediaMax(374px) {
      font-size: 13px;
    }
  }

  &__count {
    font-size: 12px;
  }
}

.detail-grid {
  display: grid;
  align-items: start;
  grid-template-columns: minmax(0, 1fr) var(--detail-side-width);
  gap: var(--detail-gap);
  margin-top: var(--detail-gap);

  .detail-section,
  :deep(.reviews-widget) {
    min-width: 0;
    padding: var(--detail-padding);
    margin: 0;
    background: var(--fv-color-bg-primary);
    border-radius: var(--fv-radius-lg);
    box-shadow: none;
  }

  :deep(.ant-btn:not(.ant-btn-icon-only)) {
    transition-property: background-color, border-color, color, box-shadow;
    border-radius: 999px;
    min-height: var(--detail-action-height);
    font-size: 14px;
    box-shadow: none;
  }

  :deep(button),
  :deep(input),
  :deep(textarea) {
    scroll-margin-block: var(--detail-scroll-offset) 88px;
  }

  @include mediaMax($tablet - 0.02px) {
    grid-template-columns: minmax(0, 1fr);
  }
}

.detail-column {
  display: flex;
  flex-direction: column;
  gap: var(--detail-gap);
  min-width: 0;

  > * {
    scroll-margin-top: var(--detail-scroll-offset);
  }

  @include mediaMax($tablet - 0.02px) {
    display: contents;
  }
}

.detail-section {
  &__title {
    margin-bottom: var(--detail-gap);
  }

  &__text {
    margin: 0;
    font: 400 16px/24px var(--fv-font-ui);
    white-space: pre-line;

    @include mediaMax($tablet - 0.02px) {
      font-size: 15px;
      line-height: 22px;
    }
  }

  &__footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    margin-top: 12px;
    gap: 6px;
    font-size: 13px;
    color: var(--fv-color-text-secondary);

    a {
      display: inline-flex;
      align-items: center;
      min-height: 30px;
      gap: 6px;
      color: inherit;
      text-decoration: none;
      font-weight: 500;

      &:hover {
        text-decoration: underline;
      }
    }

    @include mediaMax($tablet - 0.02px) {
      font-size: 12px;
      a {
        min-height: 40px;
      }
    }
  }

  &--similar :deep(.section-heading__title) {
    align-items: flex-start;
  }
}

.detail-genres {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: var(--detail-gap);

  span {
    padding: 6px 12px;
    font: 500 13px/18px var(--fv-font-ui);
    background: var(--fv-color-bg-secondary);
    border-radius: 999px;

    @include mediaMax($tablet - 0.02px) {
      padding: 5px 10px;
      font-size: 12px;
    }
  }
}

.similar-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  align-items: start;
  gap: 16px 12px;

  @include mediaMin(541px) {
    @include mediaMax($tablet - 0.02px) {
      grid-template-columns: repeat(4, minmax(0, 1fr));
    }
  }
}

.similar-card {
  min-width: 0;
  padding: 0;
  border: none;
  background: none;
  text-align: left;
  color: inherit;
  font: 700 14px/18px var(--fv-font-ui);
  overflow-wrap: anywhere;
  cursor: pointer;

  &:hover &__poster {
    outline: 2px solid var(--fv-color-brand);
    outline-offset: 2px;
  }

  &__poster {
    display: block;
    overflow: hidden;
    aspect-ratio: 2 / 3;
    margin-bottom: 9px;
    border-radius: var(--fv-radius-sm);
  }

  &__meta {
    display: flex;
    flex-wrap: wrap;
    gap: 2px 8px;
    margin-top: 4px;
    color: var(--fv-color-text-secondary);
    font-size: 13px;
    font-weight: 400;
  }
}
</style>
