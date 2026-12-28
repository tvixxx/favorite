<script setup lang="ts">
import { computed, ref, watch } from "vue";
import type { Actor } from "@/stores/actors/actorsStore";

const props = defineProps<{
  actor: Actor;
  large?: boolean;
  noPhotos?: boolean;
}>();
const failed = ref(false);
const image = computed(() =>
  props.large
    ? props.actor.imageUrl || props.actor.imageThumbnailUrl
    : props.actor.imageThumbnailUrl || props.actor.imageUrl
);

watch(image, () => {
  failed.value = false;
});

const initials = computed(
  () =>
    props.actor.name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((s) => s[0])
      .join("")
      .toUpperCase() || "?"
);
const tone = computed(
  () =>
    props.actor.id.split("").reduce((sum, c) => sum + c.charCodeAt(0), 0) % 5
);
</script>
<template>
  <span
    class="actor-face"
    :class="{ 'actor-face--large': large }"
    :data-tone="tone"
    aria-hidden="true"
  >
    <img
      v-if="image && !noPhotos && !failed"
      :key="image"
      :src="image"
      alt=""
      referrerpolicy="no-referrer"
      :loading="large ? 'eager' : 'lazy'"
      @error="failed = true"
    />
    <span v-else>{{ initials }}</span>
  </span>
</template>
<style scoped lang="scss">
@use "@/styles/media" as *;
.actor-face {
  display: grid;
  place-items: center;
  position: relative;
  overflow: hidden;
  flex-shrink: 0;
  width: 46px;
  aspect-ratio: 1;
  border-radius: 50%;
  font: 500 15px var(--fv-font-display);
  color: white;
  background: linear-gradient(145deg, #4676c9, #222d56);
}
.actor-face[data-tone="1"] {
  background: linear-gradient(145deg, #af5773, #5d314e);
}
.actor-face[data-tone="2"] {
  background: linear-gradient(145deg, #218675, #183b39);
}
.actor-face[data-tone="3"] {
  background: linear-gradient(145deg, #a36342, #4d3228);
}
.actor-face[data-tone="4"] {
  background: linear-gradient(145deg, #8467bd, #422f65);
}
.actor-face--large {
  width: clamp(110px, 13vw, 164px);
  aspect-ratio: 4/5;
  border-radius: 18px;
  font-size: 32px;
}
.actor-face img {
  position: absolute;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center 25%;
}
@include mediaMax(500px) {
  .actor-face--large {
    width: 84px;
    font-size: 24px;
  }
}
</style>
