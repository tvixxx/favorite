<script setup lang="ts">
import { onMounted, useTemplateRef } from "vue";
import { RouterLink } from "vue-router";
import BaseIcon from "@/components/BaseIcon/BaseIcon.vue";

defineProps<{
  movieId: string;
  title: string;
  already?: boolean;
  draft?: boolean;
}>();

const emit = defineEmits<{ again: [] }>();
const heading = useTemplateRef("heading");

onMounted(() => heading.value?.focus({ preventScroll: true }));
</script>
<template>
  <div class="cm-card cm-success" role="status">
    <BaseIcon
      name="ph:check-circle"
      :width="40"
      :height="40"
      aria-hidden="true"
    />
    <h1 ref="heading" tabindex="-1">
      {{ already ? "Уже в вашей коллекции" : "Добавлено в коллекцию" }}
    </h1>
    <p v-if="title">{{ title }}</p>
    <p v-if="draft" class="cm-hint">Ручной черновик сохранён.</p>
    <div class="cm-success__actions">
      <button type="button" class="cm-button" @click="emit('again')">
        {{ draft ? "К черновику" : "Добавить ещё" }}
      </button>
      <RouterLink
        class="cm-button cm-button--primary"
        :to="{ name: 'detail', params: { id: movieId } }"
        >Открыть карточку<BaseIcon
          name="ph:arrow-right"
          :width="18"
          :height="18"
          aria-hidden="true"
      /></RouterLink>
    </div>
  </div>
</template>
<style scoped lang="scss">
.cm-success {
  display: grid;
  justify-items: center;
  gap: 14px;
  text-align: center;
  margin: 24px auto;
  max-width: 760px;
  > svg {
    color: var(--fv-color-positive);
  }
  h1 {
    font: 700 clamp(21px, 3vw, 30px) / 1.16 var(--fv-font-display);
    outline: none;
  }
  p,
  h1 {
    margin: 0;
    color: var(--fv-color-text-primary);
  }
  &__actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 10px;
    margin-top: 8px;
  }
}
</style>
