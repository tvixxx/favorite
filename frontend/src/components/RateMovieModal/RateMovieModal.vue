<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { Checkbox as ACheckbox, message } from "ant-design-vue";
import BaseModal from "@/components/BaseModal/BaseModal.vue";
import BaseIcon from "@/components/BaseIcon/BaseIcon.vue";
import { useUserMoviesStore } from "@/stores";
import type { UserMovie } from "@/stores";
import { useMainStore } from "@/state/state";
import { useReviews } from "@/composable/useReviews";
import { FALLBACK_IMAGE_URL } from "@/constants/movies";
import MoviePoster from "@/components/MoviePoster/MoviePoster.vue";

/**
 * Модалка «Ваша оценка» (эталон): звёзды + необязательный отзыв.
 *
 * Оценка живёт в `UserMovie.personalRate` — это источник истины для «Моей оценки».
 * Если пользователь пишет текст, дополнительно создаётся/обновляется отзыв,
 * и его `rate` держим равным звёздам, чтобы панель и список отзывов не расходились.
 */

const open = defineModel<boolean>({ required: true });

const props = defineProps<{
  movieId: string;
  title: string;
  year: string;
  kind: string;
  posterUrl?: string | null;
  personalRate?: number | null;
}>();

const emit = defineEmits<{ saved: [movie: UserMovie] }>();

const MIN_REVIEW_TEXT_LENGTH = 10;

const mainStore = useMainStore();
const userMoviesStore = useUserMoviesStore();
const reviewsStore = useReviews();
const { reviews } = reviewsStore;

const userId = computed(() => mainStore.userData?.id || "");

const myReview = computed(
  () => reviews.value.find((r) => r.userId === userId.value) ?? null
);

const rate = ref(0);
const text = ref("");
const isSpoiler = ref(false);
const isSaving = ref(false);

// При каждом открытии подтягиваем актуальные значения
watch(open, (isOpen) => {
  if (!isOpen) {
    return;
  }

  rate.value = props.personalRate ?? 0;
  text.value = myReview.value?.text ?? "";
  isSpoiler.value = myReview.value?.isSpoiler ?? false;
});

const poster = computed(() => props.posterUrl || FALLBACK_IMAGE_URL);
const canSave = computed(() => rate.value > 0 && !isSaving.value);

const save = async (): Promise<void> => {
  if (!canSave.value || !userId.value) {
    return;
  }

  const trimmed = text.value.trim();

  if (trimmed && trimmed.length < MIN_REVIEW_TEXT_LENGTH) {
    message.error(
      `Минимальная длина отзыва — ${MIN_REVIEW_TEXT_LENGTH} символов`
    );

    return;
  }

  isSaving.value = true;

  try {
    const updated = await userMoviesStore.rateUserMovie(
      userId.value,
      props.movieId,
      rate.value,
      trimmed,
      trimmed ? isSpoiler.value : undefined
    );

    emit("saved", updated);
    void reviewsStore
      .fetchReviews(props.movieId, 100, true)
      .catch(() => undefined);

    message.success("Оценка сохранена");
    open.value = false;
  } catch {
    message.error("Не удалось сохранить оценку");
  } finally {
    isSaving.value = false;
  }
};
</script>

<template>
  <BaseModal v-model="open" layout="form" class="rate-modal">
    <template #title>Ваша оценка</template>

    <template #body>
      <div class="rate-modal__movie">
        <MoviePoster
          class="rate-modal__poster"
          :src="poster"
          :seed="movieId"
          :title="title"
          :alt="title"
        />
        <div class="rate-modal__movie-info">
          <span class="rate-modal__movie-title">{{ title }}</span>
          <span class="rate-modal__movie-meta"
            ><span v-if="year">{{ year }}</span
            >{{ kind }}</span
          >
        </div>
      </div>

      <span class="rate-modal__label">Оценка</span>
      <div class="rate-modal__stars">
        <a-rate v-model:value="rate" :count="10" />
        <span v-if="rate" class="rate-modal__score">
          {{ rate }}<span class="rate-modal__score-max">/10</span>
        </span>
      </div>

      <span class="rate-modal__label">
        Отзыв
        <span class="rate-modal__optional">— необязательно</span>
      </span>
      <a-textarea
        v-model:value="text"
        placeholder="Расскажите о своих впечатлениях…"
        :rows="3"
        :maxlength="500"
        show-count
      />
      <ACheckbox
        v-model:checked="isSpoiler"
        class="rate-modal__spoiler"
        :disabled="isSaving || !text.trim()"
      >
        Содержит спойлеры
      </ACheckbox>
    </template>

    <template #footer>
      <a-button class="rate-modal__cancel" @click="open = false">
        Отмена
      </a-button>
      <a-button
        type="primary"
        :disabled="!canSave"
        :loading="isSaving"
        @click="save"
      >
        <BaseIcon name="ph:check" :width="18" :height="18" />
        Сохранить оценку
      </a-button>
    </template>
  </BaseModal>
</template>

<style lang="scss">
@use "@/styles/media" as *;
/* Не scoped: содержимое BaseModal телепортируется в body */
.rate-modal {
  &__spoiler {
    margin-block: 20px;
  }

  .modal__footer {
    flex-wrap: wrap;
  }

  .modal__footer .ant-btn {
    flex: 2;
    border-radius: 999px;
    font-size: 14px;
    min-height: 40px;
    @include mediaMax($tablet - 0.02px) {
      min-height: 44px;
    }
  }

  .modal__footer .rate-modal__cancel {
    flex: 1;
  }

  &__movie {
    display: flex;
    gap: 14px;
    padding: 12px;
    margin-bottom: 20px;
    border-radius: 16px;
    background: var(--fv-color-bg-secondary);
  }

  &__poster {
    flex-shrink: 0;
    width: 46px;
    aspect-ratio: 2 / 3;
    border-radius: 10px;
    object-fit: cover;
  }

  &__movie-info {
    min-width: 0;
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 2px;
    text-align: left;
  }

  &__movie-title {
    overflow-wrap: anywhere;
    font-weight: 500;
    color: var(--fv-color-text-primary);
  }

  &__movie-meta {
    display: flex;
    gap: 8px;
    font-size: 13px;
    color: var(--fv-color-text-secondary);
  }

  &__label {
    display: block;
    margin-bottom: 8px;
    font-size: 14px;
    font-weight: 500;
    color: var(--fv-color-text-secondary);
    text-align: left;
  }

  &__optional {
    color: var(--fv-color-text-tertiary);
  }

  &__stars {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 12px;
    margin-bottom: 20px;

    .ant-rate {
      color: var(--fv-color-warning);
      font-size: clamp(20px, 6.6vw, 30px);
      display: flex;
      width: min(100%, 360px);
      justify-content: space-between;

      .ant-rate-star {
        margin: 0;
      }
    }
  }

  &__score {
    font-family: var(--fv-font-ui);
    font-size: 24px;
    font-weight: 700;
    color: var(--fv-color-text-primary);
  }

  &__score-max {
    font-family: var(--fv-font-ui);
    font-size: 15px;
    font-weight: 400;
    color: var(--fv-color-text-secondary);
  }
}
</style>
