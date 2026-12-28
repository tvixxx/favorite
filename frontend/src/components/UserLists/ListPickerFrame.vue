<script setup lang="ts">
import BaseModal from "@/components/BaseModal/BaseModal.vue";
import type { LayoutPreferences } from "@/utils/userPreferences";
defineProps<{ mode: LayoutPreferences["listAddMode"] }>();

const open = defineModel<boolean>({ required: true });
</script>
<template>
  <section
    v-if="mode === 'INLINE' && open"
    class="inline-lists"
    aria-label="Мои списки"
  >
    <h3>Мои списки</h3>
    <slot />
    <slot name="footer" />
  </section>
  <BaseModal
    v-else-if="mode !== 'INLINE'"
    v-model="open"
    overlay="blur"
    :layout="mode === 'QUICK' ? 'detail' : 'form'"
    :class="{ 'list-panel-wide': mode === 'QUICK' }"
  >
    <template #title>{{
      mode === "QUICK" ? "Куда добавить?" : "Добавить в список"
    }}</template>
    <template #body><slot /></template>
    <template #footer><slot name="footer" /></template>
  </BaseModal>
</template>
<style scoped lang="scss">
@use "@/styles/media" as *;
.inline-lists {
  padding: 20px;
  min-width: 0;
  background: var(--fv-color-bg-primary);
  border-radius: var(--fv-radius-md);
  border: 1px solid var(--fv-color-border);
  scroll-margin-top: calc(var(--fv-topbar-height) + 16px);
}
.inline-lists h3 {
  margin: 0 0 16px;
  font: 500 20px/1.3 var(--fv-font-display);
}
@include mediaMax(640px) {
  .inline-lists {
    padding: 14px;
  }
}
</style>
