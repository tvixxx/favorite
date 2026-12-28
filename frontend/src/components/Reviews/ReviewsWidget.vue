<script setup lang="ts">
import { defineAsyncComponent, computed, ref, watch } from "vue";
import { useReviews } from "@/composable/useReviews";
import { useEscapeKey } from "@/composable";
import RowsSkeleton from "@/components/Skeleton/RowsSkeleton.vue";
import StateBlock from "@/components/StateBlock/StateBlock.vue";
import ReviewItem from "@/components/Reviews/ReviewItem.vue";
import ReviewForm from "@/components/Reviews/ReviewForm.vue";
import { showErrorRequest } from "@/state/utils";
import type { Review } from "@/stores";
import { message } from "ant-design-vue";
import BaseIcon from "@/components/BaseIcon/BaseIcon.vue";
import SectionHeading from "@/components/SectionHeading/SectionHeading.vue";
import { useMainStore } from "@/state/state";

const ReportReviewModal = defineAsyncComponent({
  loader: () => import("./ReportReviewModal.vue"),
  suspensible: false,
});

const { movieId } = defineProps<{ movieId: string }>();
const emit = defineEmits<{ changed: [] }>();

const mainStore = useMainStore();
const currentUserId = computed(() => mainStore.userData?.id ?? null);
const isLoggedIn = computed(() => mainStore.isLoggedIn);

const reviewsStore = useReviews();
const { reviews, isLoading, isLoaded, isError, totalReviews } = reviewsStore;
const { fetchReviews, createReview, updateReview, deleteReview } = reviewsStore;

const MIN_REVIEW_TEXT_LENGTH = 10;

const editingReview = ref<Review | null>(null);
const isEditing = computed(() => editingReview.value !== null);
const isSaving = ref(false);
const deletingIds = ref(new Set<string>());
const reportOpen = ref(false);
const reportedId = ref("");

function report(id: string): void {
  reportedId.value = id;
  reportOpen.value = true;
}

type ReviewFormExpose = { resetForm: () => void };

const reviewFormRef = ref<ReviewFormExpose | null>(null);

const canEditReview = (review: Review) =>
  !!currentUserId.value && review.userId === currentUserId.value;
const ownReview = computed(() => reviews.value.find(canEditReview));

const startEdit = (review: Review) => {
  if (isSaving.value) {
    return;
  }

  editingReview.value = review;
};

const cancelEdit = () => {
  if (isSaving.value) {
    return;
  }

  editingReview.value = null;
};

useEscapeKey(isEditing, cancelEdit);

watch(
  () => movieId,
  async (id) => {
    if (!id) {
      return;
    }

    editingReview.value = null;
    reportOpen.value = false;
    try {
      await fetchReviews(id, 10, isLoggedIn.value);
    } catch {
      /* ignore */
    }
  },
  { immediate: true }
);

const handleSubmit = async (text: string, rate: number, isSpoiler = false) => {
  if (
    isSaving.value ||
    !currentUserId.value ||
    (!isEditing.value && ownReview.value)
  ) {
    return;
  }

  text = text.trim();
  if (!text || text.length < MIN_REVIEW_TEXT_LENGTH) {
    message.error(
      `Минимальная длина отзыва — ${MIN_REVIEW_TEXT_LENGTH} символов`
    );

    return;
  }

  isSaving.value = true;

  const submittedMovieId = movieId;

  try {
    if (isEditing.value && editingReview.value) {
      await updateReview(editingReview.value.id, { text, rate, isSpoiler });
      if (movieId !== submittedMovieId) {
        return;
      }

      message.success("Отзыв обновлён");
      editingReview.value = null;
    } else {
      await createReview({ text, rate, movieId, isSpoiler });
      if (movieId !== submittedMovieId) {
        return;
      }

      message.success("Отзыв добавлен");
      reviewFormRef.value?.resetForm();
    }

    emit("changed");
  } catch (error) {
    showErrorRequest(error);
  } finally {
    isSaving.value = false;
  }
};

const handleDelete = async (reviewId: string) => {
  if (deletingIds.value.has(reviewId) || isSaving.value) {
    return;
  }

  deletingIds.value.add(reviewId);

  const submittedMovieId = movieId;

  try {
    await deleteReview(reviewId);
    if (movieId !== submittedMovieId) {
      return;
    }

    emit("changed");
    message.success("Отзыв удалён");

    if (editingReview.value?.id === reviewId) {
      cancelEdit();
    }
  } catch (error) {
    showErrorRequest(error);
  } finally {
    deletingIds.value.delete(reviewId);
  }
};
</script>

<template>
  <section class="reviews-widget">
    <SectionHeading
      class="reviews-widget__header"
      title="Отзывы"
      icon="ph:chats"
      tag="h3"
    >
      <template #actions>
        <span v-if="isLoaded" class="reviews-widget__count">
          {{ totalReviews }}
        </span>
      </template>
    </SectionHeading>

    <StateBlock
      v-if="isError"
      class="reviews-widget__error"
      compact
      variant="error"
      icon="ph:warning-circle"
      title="Не удалось загрузить отзывы"
      description="Попробуйте обновить."
      :actions="[
        {
          label: 'Повторить',
          icon: 'ph:arrow-clockwise',
          kind: 'primary',
          onClick: () =>
            void fetchReviews(movieId, 10, isLoggedIn).catch(() => {}),
        },
      ]"
    />

    <RowsSkeleton
      v-else-if="isLoading"
      class="reviews-widget__loading"
      :count="3"
      :badge="false"
    />

    <template v-else-if="isLoaded">
      <div v-if="reviews.length" class="reviews-widget__list">
        <ReviewItem
          v-for="review in reviews"
          :key="review.id"
          :review="review"
          :can-edit="canEditReview(review)"
          :can-report="isLoggedIn && !canEditReview(review) && !review.hiddenAt"
          :is-editing="editingReview?.id === review.id"
          :busy="isSaving || deletingIds.has(review.id)"
          @edit="startEdit(review)"
          @delete="handleDelete(review.id)"
          @report="report"
        />
      </div>

      <StateBlock
        v-else
        compact
        variant="empty"
        icon="ph:chat-text"
        title="Отзывов пока нет"
        description="Будьте первым!"
      />
    </template>

    <div
      v-if="isLoggedIn && isLoaded && !isLoading"
      class="reviews-widget__form-section"
    >
      <a-button v-if="ownReview && !isEditing" @click="startEdit(ownReview)">
        Редактировать мой отзыв
      </a-button>
      <template v-else>
        <div class="reviews-widget__form-header">
          <h4 class="reviews-widget__form-title">
            {{ isEditing ? "Редактировать отзыв" : "Написать отзыв" }}
          </h4>
          <a-button
            v-if="isEditing"
            type="text"
            class="reviews-widget__cancel-edit"
            :disabled="isSaving"
            @click="cancelEdit"
          >
            <BaseIcon name="ph:x" :width="16" :height="16" />
            Отменить редактирование
          </a-button>
        </div>

        <ReviewForm
          ref="reviewFormRef"
          :key="editingReview?.id ?? 'new'"
          :is-editing="isEditing"
          :is-saving="isSaving"
          :initial-text="editingReview?.text ?? ''"
          :initial-rate="editingReview?.rate ?? 0"
          :initial-is-spoiler="editingReview?.isSpoiler ?? false"
          @submit="handleSubmit"
          @cancel="cancelEdit"
        />
      </template>
    </div>
  </section>
  <ReportReviewModal
    v-if="reportOpen"
    v-model="reportOpen"
    :review-id="reportedId"
  />
</template>

<style scoped lang="scss">
.reviews-widget {
  background: var(--fv-color-bg-primary);
  border-radius: var(--fv-radius-lg);
  padding: 26px;
  box-shadow: var(--fv-shadow-low);

  &__header {
    margin-bottom: 18px;
  }

  &__count {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 28px;
    height: 28px;
    padding: 0 8px;
    border-radius: 14px;
    background: color-mix(
      in srgb,
      var(--fv-color-accent) 10%,
      var(--fv-color-bg-primary)
    );
    color: var(--fv-color-accent);
    font-size: 0.85rem;
    font-weight: 500;
  }

  &__list > :nth-child(n + 5) {
    content-visibility: auto;
    contain-intrinsic-block-size: auto 156px;
  }

  &__list {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  &__form-section {
    margin-top: 20px;
    padding-top: 20px;
    border-top: 1px solid
      color-mix(in srgb, var(--fv-color-border) 50%, transparent);
  }

  &__form-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 1rem;
  }

  // Эталон: ghost-кнопка с красным текстом, без заливки
  &__cancel-edit {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 36px;
    padding-inline: 10px;
    color: var(--fv-color-brand);

    &:hover {
      color: var(--fv-color-brand) !important;
      background: var(--fv-color-negative-soft) !important;
    }
  }

  &__form-title {
    font-size: 1rem;
    font-weight: 500;
    color: var(--fv-color-text-primary);
    margin: 0;
  }
}
</style>
