<script lang="ts" setup>
import type { StatsBlock } from "@/shared";
import SkeletonBar from "@/components/Skeleton/SkeletonBar.vue";

const props = defineProps<StatsBlock & { loading?: boolean }>();
</script>

<template>
  <div class="stats" :aria-busy="props.loading || undefined">
    <ul class="stats__list">
      <li class="stats__item" v-for="item in props.items" :key="item.type">
        <span class="stats__item-title">{{ item.title }}</span>
        <strong v-if="!props.loading" class="stats__item-value">{{
          item.value
        }}</strong>
        <SkeletonBar
          v-else
          width="27px"
          height="16px"
          radius="5px"
          aria-hidden="true"
        />
      </li>
    </ul>
  </div>
</template>

<style scoped lang="scss">
.stats {
  &__list {
    display: flex;
    flex-direction: column;
    list-style: none;
    padding: 0;
    margin: 0;
  }

  &__item {
    display: flex;
    justify-content: space-between;
    align-items: center;
    flex-wrap: wrap;
    gap: 4px 0.75rem;
    padding: 6px 0;
    min-height: 38px;
    border-bottom: 1px solid var(--fv-color-border);

    &:last-child {
      border-bottom: none;
    }
  }

  &__item-title {
    color: var(--fv-color-text-secondary);
    font-size: 14px;
    overflow-wrap: anywhere;
  }

  &__item-value {
    margin-inline-start: auto;
    min-width: 0;
    text-align: end;
    overflow-wrap: anywhere;
    font-variant-numeric: tabular-nums;
    font-family: var(--fv-font-display);
    font-weight: 500;
    font-size: 20px;
    line-height: 24px;
    letter-spacing: -0.5px;
    color: var(--fv-color-text-primary);
  }
}
</style>
