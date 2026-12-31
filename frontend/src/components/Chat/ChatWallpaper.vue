<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useStorage } from "@vueuse/core";
import BaseModal from "@/components/BaseModal/BaseModal.vue";
import BaseIcon from "@/components/BaseIcon/BaseIcon.vue";

const props = defineProps<{ owner: string; peer: string }>();
const open = defineModel<boolean>({ required: true });
const options = {
  plain: "Как в приложении",
  aurora: "Северное сияние",
  desert: "Пески Арракиса",
};

type Wallpaper = keyof typeof options;

const key = computed(
  () => "favorite:chat-wall:" + props.owner + ":" + props.peer
);
const choice = useStorage<{ wall: Wallpaper; dim: number }>(
  key,
  { wall: "plain", dim: 46 },
  undefined,
  { writeDefaults: false }
);
const draft = ref({ ...choice.value });

watch(open, (value) => {
  if (value) draft.value = { ...choice.value };
});

const selected = computed(() => (open.value ? draft.value : choice.value));

function apply(): void {
  choice.value = { ...draft.value };
  open.value = false;
}
</script>
<template>
  <div
    aria-hidden="true"
    class="wall"
    :class="selected.wall"
    :style="{ '--dim': selected.dim / 100 }"
  ></div>
  <BaseModal v-model="open" layout="form">
    <template #title>Фон диалога</template>
    <template #body>
      <div class="walls">
        <button
          v-for="(name, wall) in options"
          :key="wall"
          type="button"
          :aria-pressed="draft.wall === wall"
          @click="draft.wall = wall"
        >
          <span
            class="sample"
            :class="wall"
            :style="{ '--dim': draft.dim / 100 }"
          ></span
          >{{ name
          }}<BaseIcon v-if="draft.wall === wall" name="ph:check-bold" />
        </button>
        <label v-if="draft.wall !== 'plain'"
          >Затемнение {{ draft.dim }}%<input
            v-model.number="draft.dim"
            type="range"
            min="0"
            max="90"
        /></label>
        <small>Только для этого диалога в этом браузере</small>
      </div>
    </template>
    <template #footer
      ><button class="apply" type="button" @click="apply">
        Применить
      </button></template
    >
  </BaseModal>
</template>
<style scoped lang="scss">
@use "@/styles/media" as *;
.wall,
.sample {
  background: color-mix(
      in srgb,
      var(--fv-color-bg-secondary) 73%,
      var(--fv-color-bg-primary)
    )
    center/cover;
  transition: opacity 0.32s var(--fv-ease);
}
.wall {
  position: absolute;
  inset: 0;
  pointer-events: none;
  z-index: -1;
}
.aurora {
  background-image: linear-gradient(
      rgb(10 17 29 / var(--dim)),
      rgb(10 17 29 / var(--dim))
    ),
    url("@/assets/chat-aurora.webp");
}
.desert {
  background-image: linear-gradient(
      rgb(10 17 29 / var(--dim)),
      rgb(10 17 29 / var(--dim))
    ),
    url("@/assets/chat-desert.webp");
  background-position: 78% 50%;
}
.sample {
  width: 84px;
  height: 52px;
  flex: none;
  border-radius: 10px;
  border: 1px solid var(--fv-color-border);
}
.walls {
  display: grid;
  gap: 8px;
  text-align: left;
}
button {
  background: none;
  color: inherit;
  font: inherit;
  border: 0;
  border-radius: 14px;
  cursor: pointer;
  display: flex;
  align-items: center;
  text-align: left;
  padding: 9px;
  gap: 12px;
}
button:hover {
  background: var(--fv-color-bg-secondary);
}
[aria-pressed="true"] {
  background: color-mix(
    in srgb,
    var(--fv-color-brand) 10%,
    var(--fv-color-bg-primary)
  );
}
button :deep(svg) {
  margin-left: auto;
  color: var(--fv-color-brand);
}
input {
  width: 100%;
  margin: 12px 0;
  accent-color: var(--fv-color-brand);
}
label {
  margin-top: 8px;
  font-size: 14px;
}
small {
  color: var(--fv-color-text-secondary);
}
.apply {
  width: 100%;
  justify-content: center;
  color: white;
  background: var(--fv-color-brand-button);
  padding: 13px;
  font-weight: 500;
}
.apply:hover {
  background: var(--fv-color-brand-hover);
}
@include mediaReducedMotion {
  .wall,
  .sample {
    transition: none;
  }
}
</style>
