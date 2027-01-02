<script setup lang="ts">
import { computed } from "vue";
import BaseIcon from "@/components/BaseIcon/BaseIcon.vue";

const props = defineProps<{
  id: string;
  label: string;
  icon: string;
  options: { value: string; label: string }[];
}>();
const value = defineModel<string>({ required: true });
const caption = computed(
  () => props.options.find((option) => option.value === value.value)?.label
);
</script>

<template>
  <label class="picker" :class="{ active: value !== 'any' }">
    <BaseIcon :name="icon" :width="18" :height="18" />
    <span>{{ caption }}</span>
    <BaseIcon name="ph:caret-down" :width="16" :height="16" />
    <select :id="id" v-model="value" :aria-label="label">
      <option
        v-for="option in options"
        :key="option.value"
        :value="option.value"
      >
        {{ option.label }}
      </option>
    </select>
  </label>
</template>

<style scoped lang="scss">
@use "@/styles/media" as *;

.picker {
  position: relative;
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: var(--tonight-target);
  padding: 8px 14px;
  border: 1px solid transparent;
  border-radius: var(--fv-radius-sm);
  background: var(--fv-color-bg-secondary);
  font: 500 14px/1.34 var(--fv-font-ui);

  span {
    flex: 1;
    min-width: 0;
  }
  &:not(.active) :deep(svg) {
    color: var(--tonight-muted);
  }
  &.active {
    color: var(--tonight-link);
    background: var(--tonight-active);
    border-color: color-mix(in srgb, var(--fv-color-accent) 26%, transparent);
  }
  @include mediaHover {
    &:hover {
      border-color: var(--fv-color-accent);
    }
  }
  &:focus-within {
    outline: 2px solid var(--fv-color-accent);
    outline-offset: 2px;
  }
  select {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    cursor: pointer;
    opacity: 0;
    font-size: 16px;
  }
  option {
    color: var(--fv-color-text-primary);
    background: var(--fv-color-bg-primary);
  }
  @include mediaMax($tablet - 0.02px) {
    gap: 6px;
    padding: 7px 10px;
  }
  @include mediaMax(399px) {
    :deep(svg:first-child) {
      display: none;
    }
  }
  @include mediaMaxHeight(500px) {
    :deep(svg:first-child) {
      display: none;
    }
  }
}
</style>
