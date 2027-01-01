<script setup lang="ts">
import { computed, shallowRef, useTemplateRef, watch } from "vue";
import { useResizeObserver } from "@vueuse/core";
import BaseIcon from "@/components/BaseIcon/BaseIcon.vue";
import BaseModal from "@/components/BaseModal/BaseModal.vue";
import MoviePoster from "@/components/MoviePoster/MoviePoster.vue";
import SkeletonBar from "@/components/Skeleton/SkeletonBar.vue";
import { countriesLabelsRu } from "@/constants/countries/production-countries";
import { FALLBACK_IMAGE_URL } from "@/constants/movies";
import { formatAverageRating, formatYear } from "@/utils";
import { contentTypeLabel } from "@/utils/content-kind";
import type { Movie } from "@/stores/movies/types";

type PreviewMovie = Pick<Movie, "id" | "title" | "isSerial" | "publishDate"> &
  Partial<
    Pick<
      Movie,
      | "contentKind"
      | "titleEn"
      | "originalTitle"
      | "imageUrl"
      | "countryCodes"
      | "averageRating"
    >
  >;

const props = defineProps<{
  movie: PreviewMovie | null;
  loading?: boolean;
  compact?: boolean;
  scoreSource?: string;
  canEdit?: boolean;
}>();
const emit = defineEmits<{ edit: [] }>();
const titleBlock = useTemplateRef<HTMLDivElement>("titleBlock");
const expanded = shallowRef(false);
const truncated = shallowRef(false);
const failed = shallowRef(false);
const zoom = shallowRef(false);
const poster = computed(() => {
  const url = props.movie?.imageUrl;

  return failed.value || url === FALLBACK_IMAGE_URL ? "" : url || "";
});
const rating = computed(() => formatAverageRating(props.movie?.averageRating));
const alternateTitles = computed(() => {
  const movie = props.movie;

  return [...new Set([movie?.titleEn, movie?.originalTitle])].filter(
    (title): title is string => !!title && title !== movie?.title
  );
});

watch([() => props.movie?.id, () => props.movie?.imageUrl], () => {
  failed.value = false;
  zoom.value = false;
  expanded.value = false;
});

function measure(): void {
  if (expanded.value || !titleBlock.value) return;
  truncated.value = Array.from(titleBlock.value.children).some(
    (element) =>
      element.scrollHeight - element.clientHeight >
      parseFloat(getComputedStyle(element).lineHeight) / 2
  );
}

useResizeObserver(titleBlock, measure);
watch([() => props.movie?.title, alternateTitles, expanded], measure, {
  flush: "post",
});
</script>

<template>
  <div
    class="catalog-preview__hero"
    :class="{ mini: compact }"
    :aria-busy="loading"
  >
    <template v-if="movie">
      <img
        v-if="poster"
        class="blur"
        alt=""
        :src="poster"
        referrerpolicy="no-referrer"
        @error="failed = true"
      />
      <div class="catalog-preview__poster">
        <component
          :is="poster ? 'button' : 'div'"
          class="poster-frame"
          :type="poster ? 'button' : undefined"
          :aria-label="poster ? 'Открыть постер' : undefined"
          @click="zoom = !!poster"
        >
          <MoviePoster
            :src="poster"
            :seed="movie.id"
            :title="movie.title"
            :alt="movie.title + ' постер'"
            class="catalog-preview__poster-img"
            priority
            @error="failed = true"
          />
        </component>
        <button
          v-if="canEdit"
          type="button"
          class="catalog-preview__edit-poster"
          aria-label="Изменить постер"
          title="Изменить постер"
          :disabled="loading"
          @click="emit('edit')"
        >
          <BaseIcon
            name="ph:pencil-simple"
            :width="18"
            :height="18"
            aria-hidden="true"
          />
        </button>
      </div>
      <div class="info">
        <div class="facts">
          <span
            ><BaseIcon
              :name="movie.isSerial ? 'ph:monitor' : 'ph:film-slate'"
              :width="16"
              :height="16"
              aria-hidden="true"
            />{{ contentTypeLabel(movie) }}</span
          >
          <span v-if="movie.publishDate">{{
            formatYear(movie.publishDate)
          }}</span>
          <span v-if="movie.countryCodes?.length">{{
            countriesLabelsRu(movie.countryCodes)
          }}</span>
        </div>
        <div ref="titleBlock" :class="{ clamped: !expanded }">
          <h2 class="catalog-preview__title">{{ movie.title }}</h2>
          <p v-for="name in alternateTitles" :key="name" class="original">
            {{ name }}
          </p>
        </div>
        <button
          v-if="truncated"
          type="button"
          class="expand"
          :aria-expanded="expanded"
          @click="expanded = !expanded"
        >
          {{ expanded ? "Свернуть" : "Полное название" }}
          <BaseIcon
            :name="expanded ? 'ph:caret-up' : 'ph:caret-down'"
            :width="16"
            :height="16"
            aria-hidden="true"
          />
        </button>
        <div v-if="rating" class="score">
          <BaseIcon
            name="ph:star-fill"
            :width="20"
            :height="20"
            aria-hidden="true"
          />
          <b class="catalog-preview__rating-num">{{ rating }}</b>
          <span>/ 10</span>
          <span class="source">{{ scoreSource || "По отзывам" }}</span>
        </div>
        <span v-else class="unrated">{{
          scoreSource ? "Без оценок" : "Нет оценок по отзывам"
        }}</span>
        <small v-if="failed">Постер не загрузился</small>
      </div>
    </template>
    <template v-else>
      <SkeletonBar
        class="skeleton-poster"
        width="var(--poster-width)"
        aspect="2/3"
        radius="12px"
      />
      <div class="info skeleton-lines">
        <SkeletonBar width="54%" height="14px" />
        <SkeletonBar width="92%" height="28px" />
        <SkeletonBar width="63%" height="16px" />
        <SkeletonBar width="42%" height="20px" />
      </div>
    </template>
  </div>
  <BaseModal v-if="movie && poster && zoom" v-model="zoom" hide-footer>
    <template #title>Постер</template>
    <template #body
      ><img
        class="full"
        :src="poster"
        :alt="movie.title"
        referrerpolicy="no-referrer"
        @error="failed = true"
    /></template>
  </BaseModal>
</template>

<style scoped lang="scss">
@use "@/styles/media" as *;
.catalog-preview__hero {
  --poster-width: 120px;
  display: flex;
  align-items: center;
  gap: 24px;
  padding: 28px 74px 28px var(--preview-pad);
  min-width: 0;
  background: linear-gradient(125deg, #181c25, #37465a);
  position: relative;
  isolation: isolate;
  overflow: hidden;
  color: white;
  overflow-wrap: anywhere;
  &.mini {
    --poster-width: 92px;
    gap: 16px;
    padding: 24px 62px 24px 22px;
  }
}
.blur,
.catalog-preview__hero::after {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  z-index: -1;
  pointer-events: none;
}
.blur {
  filter: blur(19px);
  transform: scale(1.16);
}
.catalog-preview__hero::after {
  content: "";
  background: linear-gradient(100deg, #08091194, #1311187a),
    linear-gradient(0deg, #0b0c13b5, transparent 90%);
}
.catalog-preview__poster,
.skeleton-poster {
  width: var(--poster-width);
  aspect-ratio: 2/3;
  flex: none;
  position: relative;
}
.poster-frame {
  display: block;
  width: 100%;
  height: 100%;
  overflow: hidden;
  border: 0;
  border-radius: 12px;
  padding: 0;
  background: #17171b;
}
button.poster-frame {
  cursor: zoom-in;
}
.catalog-preview__poster-img :deep(img) {
  object-fit: contain;
}
.catalog-preview__poster-img :deep(.movie-poster__caption) {
  display: none;
}
.catalog-preview__edit-poster {
  position: absolute;
  bottom: 5px;
  right: 5px;
  width: var(--preview-action);
  height: var(--preview-action);
  border: 0;
  border-radius: 50%;
  background: var(--fv-color-bg-primary);
  color: var(--fv-color-text-primary);
  display: grid;
  place-items: center;
  cursor: pointer;
  &:disabled {
    opacity: 0.55;
    cursor: default;
  }
}
.info {
  min-width: 0;
  display: grid;
  gap: 8px;
  font: 400 14px/1.45 var(--fv-font-ui);
}
.skeleton-lines {
  flex: 1;
  gap: 15px;
}
.facts,
.facts span,
.score,
.expand {
  display: flex;
  align-items: center;
}
.facts {
  flex-wrap: wrap;
  font-weight: 500;
  line-height: 1.28;
  row-gap: 5px;
  span {
    gap: 7px;
    min-width: 0;
  }
  span + span {
    border-left: 1px solid #fff7;
    margin-left: 10px;
    padding-left: 10px;
  }
  svg {
    flex: none;
  }
}
.catalog-preview__title {
  font: 700 clamp(26px, 3vw, 36px) / 1.14 var(--fv-font-display);
  color: white;
  letter-spacing: -0.035em;
  margin: 0;
  padding-bottom: 0.12em;
}
.mini h2 {
  font-size: 24px;
}
.original {
  margin: 4px 0 0;
  font-size: 15px;
  color: white;
}
.clamped {
  h2,
  p {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 3;
    overflow: hidden;
  }
  p {
    -webkit-line-clamp: 1;
  }
}
.expand {
  justify-self: start;
  gap: 6px;
  min-height: 34px;
  padding: 0;
  color: white;
  background: none;
  border: 0;
  font: 500 13px/18px var(--fv-font-ui);
  text-decoration: underline;
  text-underline-offset: 3px;
  cursor: pointer;
}
.score {
  gap: 7px;
  flex-wrap: wrap;
  margin-top: 8px;
  b {
    font: 700 26px/1.2 var(--fv-font-display);
    letter-spacing: -0.05em;
  }
  svg {
    color: var(--fv-color-warning);
  }
}
.source {
  margin-left: 5px;
  border-left: 1px solid #fff7;
  padding-left: 12px;
}
.unrated {
  margin-top: 8px;
}
button:focus-visible {
  outline: 2px solid white;
  outline-offset: 2px;
  box-shadow: 0 0 0 5px #1e2738;
}
.full {
  display: block;
  width: 100%;
  max-height: 70dvh;
  object-fit: contain;
  margin: 0 auto 20px;
}
@include mediaMax(920px) {
  .catalog-preview__hero:not(.mini) {
    padding-block: 22px;
    gap: 20px;
  }
}
@include mediaMax($tablet - 0.02px) {
  .catalog-preview__hero,
  .catalog-preview__hero.mini,
  .catalog-preview__hero:not(.mini) {
    --poster-width: 78px;
    gap: 14px;
    padding: 32px 52px 20px 16px;
  }
  .info {
    gap: 7px;
    font-size: 13px;
  }
  .facts {
    font-size: 12px;
    span + span {
      margin-left: 7px;
      padding-left: 7px;
    }
    svg {
      display: none;
    }
  }
  .catalog-preview__title,
  .mini h2 {
    font-size: clamp(20px, 5.5vw, 25px);
  }
  .original {
    font-size: 13px;
  }
  .score {
    gap: 5px;
    margin-top: 3px;
    b {
      font-size: 21px;
    }
  }
  .source {
    margin: 0;
    border: 0;
    padding: 0;
    width: 100%;
  }
  .catalog-preview__edit-poster {
    right: -4px;
    bottom: -6px;
  }
}
@include mediaMax(374px) {
  .catalog-preview__hero.mini,
  .catalog-preview__hero:not(.mini) {
    --poster-width: 68px;
    padding: 54px 14px 16px;
    gap: 12px;
  }
  .catalog-preview__title,
  .mini h2 {
    font-size: 19px;
  }
}
@include mediaMaxHeight(500px) {
  .catalog-preview__hero.mini,
  .catalog-preview__hero:not(.mini) {
    --poster-width: 72px;
    padding: 18px 56px 16px 16px;
    gap: 14px;
  }
  .catalog-preview__title,
  .mini h2 {
    font-size: 20px;
  }
  .score {
    margin: 0;
  }
}
</style>
