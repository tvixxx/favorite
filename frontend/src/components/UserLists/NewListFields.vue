<script setup lang="ts">
import {
  DEFAULT_LIST_COLOR,
  LIST_COLOR_SWATCHES,
} from "@/constants/listColors";
import { parseListLabels } from "@/utils/list-labels";
import type { CreateUserListPayload } from "@/stores/userLists/types";

const props = defineProps<{
  busy: boolean;
  movieId: string | null;
  create: (payload: CreateUserListPayload) => Promise<boolean>;
}>();
const expanded = defineModel<boolean>("expanded", { required: true });
const name = defineModel<string>("name", { required: true });
const labels = defineModel<string>("labels", { required: true });
const color = defineModel<string>("color", { required: true });

async function submit(include: boolean): Promise<void> {
  if (props.busy || !name.value.trim() || !props.movieId) return;
  if (
    await props.create({
      name: name.value.trim(),
      labels: parseListLabels(labels.value),
      color: color.value,
      ...(include ? { movieId: props.movieId } : {}),
    })
  ) {
    name.value = "";
    labels.value = "";
    color.value = DEFAULT_LIST_COLOR;
    expanded.value = false;
  }
}
</script>
<template>
  <div class="new-list">
    <button
      class="lists-modal__new"
      type="button"
      :aria-expanded="expanded"
      :disabled="busy"
      @click="expanded = !expanded"
    >
      {{ expanded ? "Свернуть форму" : "+ Новый список" }}
    </button>
    <form v-show="expanded" @submit.prevent="submit(true)">
      <a-input
        v-model:value="name"
        :disabled="busy"
        placeholder="Название списка"
        aria-label="Название списка"
        :maxlength="80"
      />
      <a-input
        v-model:value="labels"
        :disabled="busy"
        placeholder="Метки списка через запятую"
        aria-label="Метки списка через запятую"
        :maxlength="140"
      />
      <div class="colors" role="group" aria-label="Цвет обложки">
        <button
          v-for="swatch in LIST_COLOR_SWATCHES"
          :key="swatch"
          type="button"
          :aria-pressed="color === swatch"
          :aria-label="'Цвет ' + swatch"
          :style="{ backgroundColor: swatch }"
          :disabled="busy"
          @click="color = swatch"
        >
          {{ color === swatch ? "✓" : "" }}
        </button>
      </div>
      <div class="new-list__buttons">
        <a-button
          :disabled="busy || name.trim().length < 2"
          @click="submit(false)"
          >Только создать</a-button
        >
        <a-button
          type="primary"
          html-type="button"
          @click="submit(true)"
          :disabled="busy || name.trim().length < 2"
          >Создать и добавить</a-button
        >
      </div>
    </form>
  </div>
</template>
<style scoped lang="scss">
.new-list form {
  display: grid;
  gap: 12px;
  padding: 8px 0;
}
.new-list__buttons,
.colors {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}
.colors button {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  border: 0;
  color: white;
  cursor: pointer;
}
.colors button[aria-pressed="true"] {
  outline: 2px solid var(--fv-color-text-primary);
  outline-offset: 2px;
}
.lists-modal__new {
  min-height: 44px;
  background: transparent;
  border: 0;
  color: var(--fv-color-accent);
  font: 500 15px var(--fv-font-ui);
  cursor: pointer;
  padding: 0;
}
</style>
