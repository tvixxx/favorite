<script setup lang="ts">
import { shallowRef, watch, useTemplateRef } from "vue";
import BaseModal from "@/components/BaseModal/BaseModal.vue";
import BaseIcon from "@/components/BaseIcon/BaseIcon.vue";

const props = defineProps<{ label: string; compact?: boolean }>();

const open = defineModel<boolean>({ required: true });
const scrolled = shallowRef(false);
const closeButton = useTemplateRef<HTMLButtonElement>("closeButton");

watch(
  () => props.compact,
  () => {
    const button = closeButton.value;

    if (!button) return;
    button.parentElement
      ?.querySelector(".modal__body")
      ?.scrollTo?.({ top: 0, behavior: "instant" });

    scrolled.value = false;
    button.focus({ preventScroll: true });
  },
  { flush: "post" }
);

watch(open, () => {
  scrolled.value = false;
});

function syncHeading(event: Event): void {
  const body = event.target;

  if (!(body instanceof HTMLElement) || !body.classList.contains("modal__body"))
    return;

  const hero = body.querySelector<HTMLElement>(".catalog-preview__hero");

  scrolled.value = !!hero && body.scrollTop >= hero.offsetHeight - 64;
}
</script>

<template>
  <BaseModal
    v-model="open"
    headerless
    layout="quick"
    :aria-label="label"
    :hide-footer="!$slots.footer"
    class="film-preview"
    :class="{ 'film-preview--compact': compact }"
    @scroll.capture="syncHeading"
  >
    <template #cover>
      <div
        v-if="scrolled"
        class="preview-caption"
        data-sheet-handle
        aria-hidden="true"
      >
        <span>{{ label }}</span>
      </div>
      <button
        type="button"
        ref="closeButton"
        class="preview-close"
        aria-label="Закрыть"
        @click="open = false"
      >
        <BaseIcon name="ph:x" :width="18" :height="18" aria-hidden="true" />
      </button>
    </template>
    <template #body><slot /></template>
    <template v-if="$slots.footer" #footer><slot name="footer" /></template>
  </BaseModal>
</template>

<style lang="scss">
@use "@/styles/media" as *;
.modal.modal--quick.film-preview {
  --preview-action: 40px;
  --preview-pad: 28px;
  --preview-gap: 24px;
  position: relative;
  max-width: min(920px, 94vw);
  max-height: min(92%, 920px);
  &.film-preview--compact {
    max-width: min(540px, 94vw);
    --preview-pad: 22px;
    --preview-gap: 18px;
  }
  .modal__body {
    scroll-padding-block: 60px 18px;
  }
  .modal__footer {
    background: var(--fv-color-bg-primary);
    border-top: 1px solid var(--fv-color-border);
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 15px var(--preview-pad) max(15px, env(safe-area-inset-bottom, 0px));
  }
  .preview-caption {
    position: absolute;
    z-index: 2;
    inset: 0 0 auto;
    display: flex;
    align-items: center;
    height: 64px;
    padding: 8px 66px 0 var(--preview-pad);
    box-sizing: border-box;
    background: var(--fv-color-bg-primary);
    border-bottom: 1px solid var(--fv-color-border);
    font: 500 16px/22px var(--fv-font-display);
    span {
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
  }
  .preview-caption + .preview-close {
    color: var(--fv-color-text-primary);
    background: var(--fv-color-bg-secondary);
    border-color: transparent;
  }
  .preview-close {
    position: absolute;
    z-index: 4;
    right: 16px;
    top: 16px;
    width: 40px;
    height: 40px;
    display: grid;
    place-items: center;
    border-radius: 50%;
    background: #15171aba;
    backdrop-filter: blur(8px);
    color: white;
    cursor: pointer;
    border: 1px solid #fff4;
    padding: 0;
    @include mediaHover {
      &:hover {
        background: #15171a;
      }
    }
    &:focus-visible {
      outline: 2px solid white;
      box-shadow: 0 0 0 5px #1e2738;
    }
  }
  @include mediaMax(920px) {
    --preview-pad: 22px;
    --preview-gap: 20px;
    max-width: 96vw;
  }
  &.modal--sheet {
    --preview-action: 44px;
    --preview-pad: 18px;
    --preview-gap: 18px;
    max-height: 94%;
    max-width: 100%;
    .preview-close {
      top: 10px;
      right: max(10px, env(safe-area-inset-right, 0px));
    }
    .modal__footer {
      padding: 12px 16px calc(12px + env(safe-area-inset-bottom, 0px));
      gap: 8px;
      justify-content: center;
    }
  }
  @include mediaMax(374px) {
    &.modal--sheet {
      --preview-pad: 14px;
      --preview-gap: 16px;
    }
  }
  @include mediaMaxHeight(500px) {
    max-height: 100%;
    &.modal--sheet {
      max-height: 100%;
    }
    .modal__footer {
      padding-block: 8px calc(8px + env(safe-area-inset-bottom, 0px));
    }
  }
}
</style>
