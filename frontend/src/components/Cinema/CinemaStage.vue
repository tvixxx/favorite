<script setup lang="ts">
import { onMounted, onBeforeUnmount, useTemplateRef, watch } from "vue";
import { hasActiveFocusTrap } from "@/composable/useFocusTrap";
import { createCurtains } from "./curtains";

const active = defineModel<boolean>({ required: true });
const stage = useTemplateRef<HTMLElement>("stage");
let curtains: ReturnType<typeof createCurtains> | undefined;

function onKeydown(event: KeyboardEvent): void {
  if (
    event.repeat ||
    event.defaultPrevented ||
    event.isComposing ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    hasActiveFocusTrap()
  )
    return;

  const exit = event.key === "Escape";

  if (!exit && !["k", "л"].includes(event.key.toLowerCase())) return;
  if (
    document.querySelector(
      '.driver-active, [aria-modal="true"], .ant-dropdown:not(.ant-dropdown-hidden), .ant-select-open, .ant-picker-dropdown:not(.ant-picker-dropdown-hidden)'
    )
  )
    return;

  const target = event.target;

  if (
    target instanceof HTMLElement &&
    (target.isContentEditable ||
      target.closest("input,textarea,select,[role=textbox]"))
  )
    return;
  active.value = exit ? false : !active.value;
}

function update(value: boolean): void {
  document.documentElement.classList.toggle("fv-cinema", value);
  if (value) stage.value?.classList.add("loaded");
  if (
    value &&
    stage.value &&
    !curtains &&
    typeof ResizeObserver !== "undefined"
  )
    curtains = createCurtains(stage.value);
  curtains?.set(value);
}

watch(active, update);
onMounted(() => {
  window.addEventListener("keydown", onKeydown);
  if (active.value) update(true);
});

onBeforeUnmount(() => {
  window.removeEventListener("keydown", onKeydown);
  document.documentElement.classList.remove("fv-cinema");
  curtains?.dispose();
});
</script>
<template>
  <div ref="stage" class="cinema-stage" aria-hidden="true"></div>
</template>
<style lang="scss">
@use "@/styles/media" as *;
#app:has(> .cinema-stage) {
  isolation: isolate;
}
.cinema-stage {
  position: fixed;
  inset: 0;
  pointer-events: none;
  z-index: -1;
  overflow: hidden;
  contain: strict;
  background: #080609;
  opacity: 0;
  transition: opacity 0.56s cubic-bezier(0.36, 0, 0.63, 1);
  &.loaded {
    --fv-cinema-room: url("@/assets/cinema-room.jpg");
  }
  &::before {
    content: "";
    position: absolute;
    inset: 0;
    background: linear-gradient(180deg, #100f1300, #100f1361 52%, #09060977),
      var(--fv-cinema-room, none) center top / 100% 100% no-repeat;
    mask-image: linear-gradient(
      to right,
      transparent 9%,
      #000 18% 82%,
      transparent 91%
    );
  }
  &::after {
    content: "";
    position: absolute;
    inset: 0;
    background: radial-gradient(
      ellipse 42% 33% at 50% 0%,
      #ffb25730,
      transparent 90%
    );
    opacity: 0;
  }
  canvas {
    position: absolute;
    height: 100%;
    left: 0;
    top: 0;
    pointer-events: none;
  }
  canvas + canvas {
    left: auto;
    right: 0;
    transform: scaleX(-1);
  }
}
@keyframes fv-projector {
  0%,
  100% {
    opacity: 0;
  }
  32% {
    opacity: 1;
  }
}
:root.fv-cinema[data-theme] {
  --fv-color-bg-primary: #211f21;
  --fv-color-bg-container: #211f21;
  --fv-color-bg-secondary: #0b0809;
  --fv-color-text-primary: #fff9f4;
  --fv-color-text-secondary: #cfc7c4;
  --fv-color-text-tertiary: #b5aba8;
  --fv-color-bg-inverted: #fff5e8;
  --fv-color-text-inverted: #191617;
  --fv-color-border: #453e40;
  --fv-color-bg-hover: #ffffff1a;
  --fv-color-accent: #bbdcff;
  --fv-color-link: #a7d6ff;
  --fv-color-nav-icon: white;
  --fv-skeleton-base: #ffffff22;
  --fv-color-bg-active-soft: #393238;
  .topbar {
    background: #140e0fb8;
    border-color: #fff2;
    backdrop-filter: blur(8px);
  }
  .library-app-layout,
  .favorites,
  .friends-page,
  .leaderboard {
    background: transparent;
  }
  .cinema-stage {
    opacity: 1;
    transition-duration: 0.36s;
    &::after {
      animation: fv-projector 1.48s ease-out;
    }
  }
  .hero-header.panorama {
    outline: 1px solid #ffdb9c69;
    outline-offset: -1px;
    box-shadow: 0 0 25px #ffb26838, 0 0 80px #ffb26822;
  }
  .movie-card {
    box-shadow: 0 0 18px #ffa76818, 0 4px 12px #0007;
  }
}
@include mediaReducedMotion {
  .cinema-stage {
    transition: none !important;
  }
  .cinema-stage::after {
    animation: none !important;
  }
}
</style>
