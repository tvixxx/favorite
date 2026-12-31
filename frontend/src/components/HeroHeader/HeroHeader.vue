<script setup lang="ts">
import { computed, shallowRef, watch } from "vue";
import BaseIcon from "@/components/BaseIcon/BaseIcon.vue";
import BaseModal from "@/components/BaseModal/BaseModal.vue";
import { scenes, backgrounds, type Section } from "./scenes";

const props = defineProps<{
  section: Section;
  title: string;
  count?: number | null;
  countLabel?: string;
}>();
const open = shallowRef(false);
const scene = computed(() => backgrounds[props.section]);
const countText = computed(() => props.count?.toLocaleString("ru-RU") ?? "—");

watch(
  () => props.section,
  () => {
    open.value = false;
  }
);

function choose(index: number): void {
  backgrounds[props.section] = index;
  open.value = false;
}
</script>

<template>
  <div class="hero-header" :class="scene == null ? 'focus' : 'panorama'">
    <div
      v-if="scene != null"
      class="hero-header__scene"
      :class="'scene-' + scene"
      aria-hidden="true"
    ></div>
    <div class="headline">
      <h1 :title="title">{{ title }}</h1>
      <span
        class="hero-count"
        :title="countLabel || countText"
        :aria-label="countLabel || undefined"
        >{{ countText }}</span
      >
    </div>
    <div class="navigation"><slot /></div>
    <button
      v-if="scene != null"
      class="scene-button"
      type="button"
      aria-label="Сменить кадр"
      title="Сменить кадр"
      aria-haspopup="dialog"
      @click="open = true"
    >
      <BaseIcon name="ph:image" />
    </button>
    <slot v-else name="action" />
    <BaseModal v-if="scene != null" v-model="open" hide-footer>
      <template #title>Кадр для шапки</template>
      <template #body>
        <div class="frames">
          <button
            v-for="(label, index) in scenes"
            :key="label"
            type="button"
            :aria-label="label"
            :aria-pressed="scene === index"
            class="frame"
            @click="choose(index)"
          >
            <span
              class="hero-header__scene"
              :class="'scene-' + index"
              aria-hidden="true"
            ></span>
            {{ label }}
            <BaseIcon v-if="scene === index" name="ph:check-circle-fill" />
          </button>
        </div>
      </template>
    </BaseModal>
  </div>
</template>

<style scoped lang="scss">
@use "@/styles/media" as *;
.hero-header {
  position: relative;
  display: grid;
  width: 100%;
  min-width: 0;
  align-items: center;
  gap: 18px;
  color: var(--fv-color-text-primary);
}
.focus {
  grid-template-columns: minmax(0, 1fr) auto auto;
  .navigation {
    justify-self: end;
  }
}
.headline {
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 12px;
}
h1,
.hero-count {
  margin: 0;
  color: inherit;
  font: 700 clamp(30px, 3.2vw, 41px) / 1.44 var(--fv-font-display);
  letter-spacing: -0.035em;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.hero-count {
  flex: none;
  max-width: 32%;
  font-size: 17px;
  line-height: 1.35;
  letter-spacing: 0;
  color: var(--fv-color-text-secondary);
  align-self: start;
  margin-top: 4px;
}
.navigation {
  min-width: 0;
  max-width: 100%;
}
.panorama,
.frame {
  isolation: isolate;
  background: #101115;
  color: #fff;
  overflow: hidden;
}
.panorama {
  border-radius: 23px;
  min-height: 184px;
  padding: 27px 28px 23px 32px;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 25px 16px;
  align-content: center;
  h1 {
    margin-block: -0.12em;
    font-size: clamp(38px, 4.2vw, 54px);
    text-shadow: 0 2px 20px #0005;
  }
  .headline {
    grid-column: 1/-1;
    max-width: 88%;
    gap: 16px;
  }
  .hero-count {
    font-size: 18px;
    align-self: center;
    border: 1px solid #fff5;
    background: #18181c66;
    border-radius: 11px;
    color: white;
    padding: 3px 10px;
    margin: 0;
  }
}
.hero-header__scene {
  position: absolute;
  inset: 0;
  z-index: -1;
  container-type: size;
  overflow: hidden;
  &::before,
  &::after {
    content: "";
    position: absolute;
  }
  &::before {
    top: 50%;
    left: 62%;
    width: max(100%, 620cqh);
    aspect-ratio: 3/2;
    translate: -62% var(--scene-offset);
    background: url("@/assets/cinema-scenes.jpg") center/100% 100%;
  }
  &::after {
    inset: 0;
    background: linear-gradient(
        90deg,
        #090a10d9,
        #090a1080 38%,
        transparent 73%
      ),
      linear-gradient(0deg, #07070a77, transparent 65%);
  }
}
.scene-0 {
  --scene-offset: -12.5%;
}
.scene-1 {
  --scene-offset: -37.5%;
}
.scene-2 {
  --scene-offset: -62.5%;
}
.scene-3 {
  --scene-offset: -87.5%;
}
.scene-button,
.frame {
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  border: 1px solid #fff5;
  border-radius: 13px;
}
.scene-button {
  width: 42px;
  height: 42px;
  background: #13111a80;
  color: white;
  backdrop-filter: blur(10px);
}
.frames {
  display: grid;
  gap: 12px;
  padding: 5px 5px 24px;
}
.frame {
  position: relative;
  font: 500 16px/1.3 var(--fv-font-ui);
  min-height: 70px;
  padding: 12px 16px;
  justify-content: space-between;
  &[aria-pressed="true"] {
    outline: 2px solid var(--fv-color-brand);
    outline-offset: 1px;
  }
}
.scene-button:hover,
.frame:hover {
  border-color: white;
}
.scene-button:focus-visible,
.frame:focus-visible {
  outline: 2px solid white;
  outline-offset: -5px;
}
:deep(.section-nav) {
  display: flex;
  gap: 2px;
  max-width: 100%;
  width: fit-content;
  background: var(--fv-color-bg-primary);
  border-radius: 26px;
  padding: 4px;
  overflow-x: auto;
  scrollbar-width: none;
  overscroll-behavior-x: contain;
}
:deep(.section-tab) {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  border: none;
  background: none;
  cursor: pointer;
  min-height: 36px;
  border-radius: 20px;
  font: 500 14px/1.2 var(--fv-font-ui);
  text-decoration: none;
  white-space: nowrap;
  color: var(--fv-color-text-secondary);
  padding: 0 14px;
  gap: 7px;
  &:hover {
    background: var(--fv-color-bg-hover);
  }
  &:focus-visible {
    outline: 2px solid currentColor;
    outline-offset: -3px;
    box-shadow: none;
  }
  &[aria-current="page"],
  &.library-subnav__chip--active,
  &[aria-selected="true"],
  &[aria-pressed="true"] {
    color: var(--fv-color-text-inverted);
    background: var(--fv-color-bg-inverted);
    font-weight: 700;
  }
}
.panorama :deep(.section-nav) {
  background: #100e18a1;
  backdrop-filter: blur(20px);
  border: 1px solid #fff3;
  border-radius: 16px;
  gap: 0;
}
.panorama :deep(.section-tab) {
  color: white;
  border-radius: 12px;
  &:hover {
    background: #ffffff35;
  }
  &[aria-current="page"],
  &.library-subnav__chip--active,
  &[aria-selected="true"],
  &[aria-pressed="true"] {
    background: white;
    color: #1d2023;
  }
}
:deep(.hero-action) {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 0 18px;
  height: 44px;
  background: var(--fv-color-brand-button);
  color: white;
  border-radius: 24px;
  border: 0;
  cursor: pointer;
  white-space: nowrap;
  font: 700 15px var(--fv-font-ui);
}
@include mediaMax(1050px) {
  .focus {
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 14px;
  }
  .focus .navigation {
    grid-row: 2;
    grid-column: 1/-1;
    justify-self: start;
  }
}
@include mediaMax(840px) {
  .panorama {
    min-height: 160px;
    padding: 22px;
    gap: 20px 10px;
  }
  .panorama :deep(.section-tab) {
    padding-inline: 11px;
  }
}
@include mediaMax(700px) {
  .hero-header h1 {
    font-size: clamp(21px, 6.45vw, 29px);
  }
  .hero-header .headline {
    gap: 7px;
    max-width: 100%;
  }
  .hero-header .hero-count {
    font-size: 13px;
    max-width: 27%;
  }
  .focus {
    gap: 12px;
  }
  .panorama {
    border-radius: 18px;
    min-height: 142px;
    gap: 20px 8px;
    padding: 18px 12px 14px;
    .headline {
      grid-column: 1;
    }
    .navigation {
      grid-column: 1/-1;
    }
    .hero-count {
      border-radius: 8px;
      padding: 3px 6px;
    }
  }
  .scene-button {
    grid-row: 1;
    grid-column: 2;
    width: 38px;
    height: 38px;
  }
  :deep(.hero-action) {
    width: 42px;
    height: 42px;
    padding: 0;
    border-radius: 13px;
  }
  :deep(.hero-action span) {
    display: none;
  }
  :deep(.section-tab) {
    font-size: 13px;
    padding: 0 10px;
    gap: 5px;
  }
  .panorama :deep(.section-tab) {
    padding-inline: 9px;
  }
}
@include mediaMax(370px) {
  .panorama h1 {
    font-size: 19px;
  }
  .panorama :deep(.section-tab) {
    padding-inline: 6px;
    gap: 4px;
  }
}
</style>
