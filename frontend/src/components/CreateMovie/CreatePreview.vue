<script setup lang="ts">
import { computed, shallowRef, watch, useTemplateRef } from "vue";
import { useResizeObserver } from "@vueuse/core";
import MoviePoster from "@/components/MoviePoster/MoviePoster.vue";
import BaseIcon from "@/components/BaseIcon/BaseIcon.vue";
import { countriesLabelsRu } from "@/constants/countries/production-countries";

const props = defineProps<{
  title: string;
  original?: string | null;
  poster?: string | null;
  seed: string;
  year?: string | number | null;
  format?: string;
  countries?: string[];
  rating?: number;
  compact?: boolean;
}>();
const failed = shallowRef<string | null>();

watch(
  () => props.poster,
  () => {
    failed.value = undefined;
  }
);

const countryNames = computed(() => countriesLabelsRu(props.countries));
const titleElement = useTemplateRef<HTMLElement>("titleElement");
const truncated = shallowRef(false);
const expanded = shallowRef(false);

function measureTitle(): void {
  const el = titleElement.value;

  if (!el || expanded.value || !el.clientHeight) return;
  truncated.value =
    el.scrollHeight - el.clientHeight >
    parseFloat(getComputedStyle(el).lineHeight) / 2;
}

useResizeObserver(titleElement, measureTitle);
watch(
  () => props.title,
  () => {
    expanded.value = false;
  }
);

watch([() => props.title, expanded], measureTitle, { flush: "post" });
</script>
<template>
  <div
    class="cm-preview"
    :class="{
      'cm-preview--compact': compact,
      'cm-preview--modes': !!$slots.default,
    }"
  >
    <slot />
    <div class="cover">
      <img
        v-if="poster && poster !== failed"
        class="blur"
        :src="poster"
        alt=""
        referrerpolicy="no-referrer"
        @error="failed = poster"
      />
      <MoviePoster
        class="cover__poster"
        :src="poster"
        :seed="seed"
        :title="title"
        alt="Предпросмотр постера"
        @error="failed = poster"
      />
      <div class="cover__info">
        <div v-if="format || year || countryNames" class="cm-meta">
          <span v-if="format">{{ format }}</span
          ><span v-if="year">{{ year }}</span
          ><span v-if="countryNames">{{ countryNames }}</span>
        </div>
        <component
          :is="compact ? 'h2' : 'h1'"
          ref="titleElement"
          class="cover__title"
          :class="{ 'cover__title--short': !expanded }"
          tabindex="-1"
          >{{ title || "Новое произведение" }}</component
        >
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
        <p v-if="original && original !== title">{{ original }}</p>
        <span v-if="rating"
          ><BaseIcon
            name="ph:star-fill"
            :width="16"
            :height="16"
            aria-hidden="true"
          />
          {{ rating }} / 10</span
        >
      </div>
    </div>
    <p v-if="poster && failed === poster" class="cm-hint" role="status">
      Не удалось открыть постер. Показана обложка Favorite.
    </p>
  </div>
</template>
<style scoped lang="scss">
@use "@/styles/media" as *;
.cm-preview {
  position: relative;
  min-width: 0;
}
.cover {
  position: relative;
  isolation: isolate;
  overflow: hidden;
  display: flex;
  align-items: center;
  gap: 24px;
  padding: 28px;
  border-radius: var(--cm-radius);
  color: white;
  background: linear-gradient(125deg, #181c25, #37465a);
  .blur,
  &::after {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    z-index: -1;
    object-fit: cover;
  }
  .blur {
    filter: blur(16px);
    transform: scale(1.14);
  }
  &::after {
    content: "";
    background: linear-gradient(100deg, #080911b8, #15121b7a),
      linear-gradient(0deg, #0b0c13aa, transparent);
  }
  &__poster {
    width: 108px;
    aspect-ratio: 2/3;
    height: auto;
    flex: none;
    border-radius: 12px;
    background: #141417;
  }
  &__poster :deep(img) {
    object-fit: contain;
  }
  &__info {
    display: grid;
    min-width: 0;
    gap: 8px;
    font-size: 14px;
    overflow-wrap: anywhere;
  }
  &__title {
    font: 700 clamp(25px, 2.7vw, 38px) / 1.12 var(--fv-font-display);
    letter-spacing: -0.03em;
    padding-bottom: 0.14em;
    &--short {
      display: -webkit-box;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 3;
      overflow: hidden;
    }
    outline: none;
  }
  p,
  &__title {
    margin: 0;
    color: white;
  }
  @include mediaMin(921px) {
    .cm-preview--modes > & {
      padding-right: 302px;
    }
  }
  @include mediaMax(920px) {
    padding: 18px;
    gap: 16px;
    &__poster {
      width: 86px;
    }
  }
  @include mediaMax(767.98px) {
    padding: 16px;
    gap: 14px;
    &__title {
      font-size: clamp(18px, 5vw, 22px);
    }
    &__poster {
      width: 68px;
    }
    &__info {
      font-size: 13px;
    }
  }
  @include mediaMax(374px) {
    padding: 12px;
    gap: 12px;
    &__poster {
      width: 58px;
    }
  }
}
.expand {
  display: inline-flex;
  justify-self: start;
  align-items: center;
  gap: 4px;
  cursor: pointer;
  padding: 4px 0;
  min-height: 36px;
  font: 500 13px/18px var(--fv-font-ui);
  color: white;
  border: 0;
  background: none;
}
.cm-preview--compact .cover {
  padding: 16px;
  gap: 14px;
  border-radius: var(--fv-radius-md);
  &__title {
    font-size: 18px;
  }
  &__poster {
    width: 60px;
  }
  &__info {
    font-size: 12px;
  }
}
</style>
