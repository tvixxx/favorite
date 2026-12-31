<script setup lang="ts">
import { computed, shallowRef, watch } from "vue";
import BaseIcon from "@/components/BaseIcon/BaseIcon.vue";
import MoviePoster from "@/components/MoviePoster/MoviePoster.vue";
import SkeletonBar from "@/components/Skeleton/SkeletonBar.vue";
import { FALLBACK_IMAGE_URL } from "@/constants/movies";
import type { UserMoviesAnalyticsContinueWatchingItem } from "@/stores/movies/types";

const props = defineProps<{
  item: UserMoviesAnalyticsContinueWatchingItem | null;
  loading?: boolean;
}>();

defineEmits<{ open: [] }>();

const posterFailed = shallowRef(false);
const posterUrl = computed(() => {
  const url = props.item?.posterUrl;

  return url && url !== FALLBACK_IMAGE_URL && !posterFailed.value ? url : null;
});

watch(
  () => props.item?.posterUrl,
  () => {
    posterFailed.value = false;
  }
);

const episodeProgress = computed(() => {
  const item = props.item;
  const episode = item?.currentEpisode ?? 0;
  const total = item?.episodeCount ?? 0;

  return item?.seasonCount === 1 && episode > 0 && episode <= total
    ? { episode, total }
    : null;
});
</script>

<template>
  <section
    class="profile-watching"
    aria-label="Продолжить смотреть"
    :aria-busy="loading || undefined"
  >
    <div class="profile-watching__art" aria-hidden="true">
      <MoviePoster
        v-if="item && posterUrl && !loading"
        :key="item.movieId"
        :src="posterUrl"
        :seed="item.movieId"
        :title="item.title"
        loading="eager"
        @error="posterFailed = true"
      />
    </div>
    <p class="profile-watching__label">
      <BaseIcon name="ph:monitor-play" />Продолжить смотреть
    </p>
    <template v-if="loading">
      <h2 aria-hidden="true"><SkeletonBar width="72%" height="0.82em" /></h2>
      <div class="profile-watching__meta" aria-hidden="true">
        <SkeletonBar width="160px" height="12px" />
      </div>
      <SkeletonBar class="profile-watching__track" height="6px" />
      <SkeletonBar
        width="min(184px,100%)"
        height="var(--profile-action-height)"
        radius="999px"
      />
    </template>
    <template v-else-if="item">
      <h2 :title="item.title">{{ item.title }}</h2>
      <div
        v-if="item.currentSeason || item.currentEpisode || item.episodeCount"
        class="profile-watching__meta"
      >
        <span v-if="item.currentSeason && item.currentSeason > 0"
          >Сезон {{ item.currentSeason }}</span
        >
        <span v-if="item.currentEpisode && item.currentEpisode > 0"
          >Серия {{ item.currentEpisode
          }}<template v-if="episodeProgress">
            из {{ episodeProgress.total }}</template
          ></span
        >
        <span
          v-if="!episodeProgress && item.episodeCount && item.episodeCount > 0"
          >Всего серий {{ item.episodeCount }}</span
        >
      </div>
      <div
        v-if="episodeProgress"
        class="profile-watching__track"
        role="progressbar"
        aria-label="Прогресс просмотра сериала"
        :aria-valuenow="episodeProgress.episode"
        :aria-valuemax="episodeProgress.total"
      >
        <span
          :style="{
            width:
              (episodeProgress.episode / episodeProgress.total) * 100 + '%',
          }"
        ></span>
      </div>
      <button
        type="button"
        class="profile-action profile-watching__action"
        @click="$emit('open')"
      >
        Открыть карточку<BaseIcon
          name="ph:arrow-right"
          :width="18"
          :height="18"
        />
      </button>
    </template>
    <h2 v-else>Нет сериалов в процессе</h2>
  </section>
</template>

<style scoped lang="scss">
@use "@/styles/media" as *;

.profile-watching {
  position: relative;
  isolation: isolate;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  justify-content: center;
  min-width: 0;
  min-height: 242px;
  padding: 22px;
  color: white;
  background: #101115;
  border-radius: var(--fv-radius-lg);
  font: 400 14px/20px var(--fv-font-ui);
  --fv-skeleton-base: rgba(255, 255, 255, 0.2);
  --fv-skeleton-sweep: rgba(255, 255, 255, 0.26);
  @include mediaTablet {
    min-height: 270px;
    padding: 26px 30px;
  }

  &__art {
    position: absolute;
    inset: 0;
    z-index: -1;
    container-type: size;
    overflow: hidden;
    &::before {
      content: "";
      position: absolute;
      width: max(100%, 620cqh);
      aspect-ratio: 3/2;
      top: 50%;
      left: calc(82% - 44cqh);
      translate: -62% -12.5%;
      background: url("@/assets/cinema-scenes.jpg") center/100% 100%;
    }
    :deep(.movie-poster) {
      position: absolute;
      inset: 0 0 0 auto;
      width: 58%;
      mask-image: linear-gradient(90deg, transparent, #000 36%);
      img {
        object-position: center 32%;
      }
    }
    &:has(.movie-poster)::after {
      background: linear-gradient(
        90deg,
        #090a10e8,
        #090a10a6 56%,
        #090a1080 72%,
        transparent 94%
      );
    }
    &::after {
      content: "";
      position: absolute;
      inset: 0;
      background: linear-gradient(
          90deg,
          #090a10e8,
          #090a1099 47%,
          transparent 84%
        ),
        linear-gradient(0deg, #07070a77, transparent 70%);
    }
  }

  &__label,
  &__meta {
    display: flex;
    align-items: center;
    margin: 0;
    gap: 8px;
    max-width: 100%;
  }
  &__label {
    font-weight: 500;
    svg {
      flex: none;
    }
  }
  h2 {
    width: 100%;
    max-width: 72%;
    margin: 20px 0 8px;
    min-height: 1.15em;
    font: 700 clamp(28px, 6.6vw, 34px) / 1.15 var(--fv-font-display);
    text-shadow: 0 1px 5px #090a1066;
    letter-spacing: -0.04em;
    overflow-wrap: anywhere;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
    @include mediaTablet {
      font-size: clamp(34px, 4vw, 48px);
    }
  }
  &__meta {
    flex-wrap: wrap;
    gap: 4px 12px;
    min-height: 20px;
    span + span {
      border-left: 1px solid #fff8;
      padding-left: 12px;
    }
  }
  &__track {
    height: 6px;
    max-width: 224px;
    width: 62%;
    margin-top: 12px;
    border-radius: 999px;
    overflow: hidden;
    background: #ffffff4a;
    > span {
      display: block;
      height: 100%;
      border-radius: inherit;
      background: var(--fv-color-brand);
    }
  }
  &__track + .skel {
    margin-top: 22px;
  }
  .profile-action.profile-watching__action {
    margin-top: 22px;
    padding-inline: 18px;
    border: none;
    color: white;
    background: var(--fv-color-brand-button);
    font-weight: 700;
    @include mediaHover {
      &:hover {
        box-shadow: var(--fv-shadow-brand-sm);
        filter: brightness(0.93);
      }
    }
  }
}
</style>
