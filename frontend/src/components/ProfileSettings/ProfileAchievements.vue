<script setup lang="ts">
import { computed, shallowRef, watch } from "vue";
import BadgesList from "@/components/Badges/BadgesList.vue";
import BaseIcon from "@/components/BaseIcon/BaseIcon.vue";
import SkeletonBar from "@/components/Skeleton/SkeletonBar.vue";
import type { Badge } from "@/stores/badges";

const props = defineProps<{
  unlocked: Badge[];
  locked: Badge[];
  loading?: boolean;
}>();
const pageSize = 3;
const view = shallowRef<"unlocked" | "locked">("unlocked");
const page = shallowRef(1);
const badges = computed(() => props[view.value]);
const pageCount = computed(() => Math.ceil(badges.value.length / pageSize));
const visibleBadges = computed(() =>
  badges.value.slice((page.value - 1) * pageSize, page.value * pageSize)
);

watch(pageCount, (count) => {
  page.value = Math.min(page.value, Math.max(1, count));
});

const selectView = (value: "unlocked" | "locked"): void => {
  if (view.value !== value) {
    view.value = value;
    page.value = 1;
  }
};
</script>

<template>
  <div class="profile-achievements" :aria-busy="loading || undefined">
    <header class="profile-achievements__heading">
      <slot />
      <SkeletonBar
        v-if="loading"
        width="min(100%, 248px)"
        height="44px"
        radius="999px"
      />
      <div
        v-else
        class="profile-achievements__controls"
        role="group"
        aria-label="Показать достижения"
      >
        <button
          type="button"
          aria-label="Открытые"
          :aria-pressed="view === 'unlocked'"
          @click="selectView('unlocked')"
        >
          Открытые <span aria-hidden="true">{{ unlocked.length }}</span>
        </button>
        <button
          type="button"
          aria-label="Закрытые"
          :aria-pressed="view === 'locked'"
          @click="selectView('locked')"
        >
          Закрытые <span aria-hidden="true">{{ locked.length }}</span>
        </button>
      </div>
    </header>
    <div
      v-if="loading"
      class="profile-achievements__list profile-achievements__placeholders"
      aria-hidden="true"
    >
      <div
        v-for="row in pageSize"
        :key="row"
        class="profile-achievements__placeholder"
      >
        <SkeletonBar
          width="34px"
          height="34px"
          radius="var(--fv-radius-control)"
        />
        <div>
          <SkeletonBar width="64%" height="14px" radius="5px" />
          <SkeletonBar width="86%" height="10px" radius="5px" />
        </div>
      </div>
    </div>
    <BadgesList
      v-else
      class="profile-achievements__list"
      role="region"
      :aria-label="
        view === 'locked' ? 'Закрытые достижения' : 'Открытые достижения'
      "
      :badges="visibleBadges"
      :show-locked="view === 'locked'"
    />
    <footer class="profile-achievements__footer">
      <SkeletonBar v-if="loading" width="100px" height="12px" />
      <span v-else
        >Получено {{ unlocked.length }} из
        {{ unlocked.length + locked.length }}</span
      >
      <div v-if="!loading && pageCount > 1" class="profile-achievements__pager">
        <button
          type="button"
          aria-label="Предыдущая страница достижений"
          :disabled="page === 1"
          @click="page--"
        >
          <BaseIcon
            name="ph:caret-left"
            :width="18"
            :height="18"
            aria-hidden="true"
          />
        </button>
        <span aria-live="polite">{{ page }} из {{ pageCount }}</span>
        <button
          type="button"
          aria-label="Следующая страница достижений"
          :disabled="page === pageCount"
          @click="page++"
        >
          <BaseIcon
            name="ph:caret-right"
            :width="18"
            :height="18"
            aria-hidden="true"
          />
        </button>
      </div>
    </footer>
  </div>
</template>

<style scoped lang="scss">
@use "@/styles/media" as *;

.profile-achievements {
  display: grid;
  min-width: 0;
  gap: 12px;
  grid-template-columns: minmax(0, 1fr);
  --profile-award-min-height: 60px;

  &__heading,
  &__controls,
  &__footer,
  &__pager {
    display: flex;
    align-items: center;
  }
  &__heading,
  &__footer {
    justify-content: space-between;
    gap: 10px;
    flex-wrap: wrap;
  }
  &__controls {
    background: var(--fv-color-bg-secondary);
    padding: 4px;
    gap: 2px;
    border-radius: 999px;
    max-width: 100%;
    button {
      padding: 0 12px;
    }
  }
  button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
    font: 500 14px/20px var(--fv-font-ui);
    color: var(--fv-color-text-secondary);
    min-height: 36px;
    min-width: 0;
    background: transparent;
    border: none;
    border-radius: 999px;
    cursor: pointer;
    &[aria-pressed="true"] {
      background: var(--fv-color-bg-inverted);
      color: var(--fv-color-text-inverted);
      font-weight: 700;
    }
    &:disabled {
      opacity: 0.45;
      cursor: default;
    }
    &:focus-visible {
      outline: 2px solid var(--fv-color-accent);
      outline-offset: 1px;
    }
    @include mediaHover {
      &:not(:disabled):not([aria-pressed="true"]):hover {
        background: var(--fv-color-bg-hover);
        color: var(--fv-color-text-primary);
      }
    }
  }

  &__list,
  &__placeholders {
    min-width: 0;
    display: grid;
    gap: 8px;
    grid-template-columns: minmax(0, 1fr);
    :deep(.badge-item) {
      min-height: var(--profile-award-min-height);
    }
    :deep(.stateblock) {
      grid-column: 1/-1;
    }
    @include mediaTablet {
      --profile-award-min-height: 86px;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 10px;
    }
  }
  &__placeholder {
    display: grid;
    grid-template-columns: 34px minmax(0, 1fr);
    align-items: center;
    gap: 10px;
    min-height: var(--profile-award-min-height);
    padding: 10px 12px;
    border-radius: var(--fv-radius-md);
    background: var(--fv-color-bg-secondary);
    > div {
      display: grid;
      gap: 5px;
    }
  }
  &__footer {
    min-height: 36px;
    font: 400 12px/16px var(--fv-font-ui);
    color: var(--fv-color-text-secondary);
  }
  &__pager {
    gap: 4px;
    button {
      width: 36px;
      padding: 0;
    }
  }
  @include mediaMax($tablet - 0.02px) {
    &__controls {
      flex: 1 1 248px;
      button {
        flex: 1;
        padding: 0 5px;
        min-height: 40px;
      }
    }
    &__footer {
      min-height: 44px;
    }
    &__pager button {
      width: 44px;
      height: 44px;
    }
  }
}
</style>
