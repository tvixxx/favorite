<script setup lang="ts">
import { computed, nextTick, shallowRef, useId, useTemplateRef } from "vue";
import BaseIcon from "@/components/BaseIcon/BaseIcon.vue";
import BaseModal from "@/components/BaseModal/BaseModal.vue";
import SkeletonBar from "@/components/Skeleton/SkeletonBar.vue";
import { formatCount, pageForRank, pageNumber } from "./ranking";

const props = defineProps<{
  total: number;
  page: number;
  pageSize: number;
  myRank?: number | null;
  busy: boolean;
  loading?: boolean;
  bottom?: boolean;
}>();
const emit = defineEmits<{ change: [number: number] }>();
const last = computed(() => Math.ceil(props.total / props.pageSize));
const mine = computed(() =>
  props.myRank ? pageForRank(props.myRank, props.pageSize) : null
);
const open = shallowRef(false);
const input = shallowRef("");
const id = useId();
const field = useTemplateRef<HTMLInputElement>("field");
const target = computed(() => pageNumber(input.value, last.value));
const range = computed(() => {
  if (target.value === null)
    return `Введите число от 1 до ${formatCount(last.value)}`;

  const start = (target.value - 1) * props.pageSize + 1;
  const end = Math.min(props.total, target.value * props.pageSize);

  return start === end
    ? `Место ${formatCount(start)}`
    : `Места ${formatCount(start)}–${formatCount(end)}`;
});

async function selectPage(): Promise<void> {
  input.value = String(props.page);
  open.value = true;
  await nextTick();
  field.value?.focus();
  field.value?.select();
}

function submit(): void {
  if (target.value === null || props.busy) {
    field.value?.focus();

    return;
  }

  open.value = false;
  emit("change", target.value);
}
</script>

<template>
  <div v-if="loading" class="pages" aria-hidden="true">
    <SkeletonBar width="38px" height="16px" />
    <SkeletonBar width="154px" height="16px" />
    <SkeletonBar width="38px" height="16px" />
  </div>
  <nav
    v-else-if="last > 1"
    class="pages"
    :class="{ 'pages--bottom': bottom }"
    :aria-label="bottom ? 'Страницы после списка' : 'Страницы рейтинга'"
  >
    <button
      type="button"
      class="arrow"
      aria-label="Предыдущая страница"
      :disabled="busy || page <= 1"
      @click="emit('change', page - 1)"
    >
      <BaseIcon name="ph:caret-left" :width="19" :height="19" />
    </button>
    <button
      type="button"
      class="choose"
      aria-haspopup="dialog"
      :disabled="busy"
      @click="selectPage"
    >
      Страница {{ formatCount(page) }} из {{ formatCount(last) }}
      <BaseIcon name="ph:caret-down" :width="16" :height="16" />
    </button>
    <button
      type="button"
      class="arrow"
      aria-label="Следующая страница"
      :disabled="busy || page >= last"
      @click="emit('change', page + 1)"
    >
      <BaseIcon name="ph:caret-right" :width="19" :height="19" />
    </button>
  </nav>
  <div v-else-if="!bottom && total" class="pages pages--summary">
    {{ total === 1 ? "Первое место" : `Места 1–${formatCount(total)}` }}
  </div>
  <BaseModal v-if="open" v-model="open" layout="form">
    <template #title>Перейти на страницу</template>
    <template #body>
      <form :id="id" class="jump" @submit.prevent="submit">
        <label :for="id + '-number'"
          >Номер от 1 до {{ formatCount(last) }}</label
        >
        <input
          :id="id + '-number'"
          ref="field"
          v-model="input"
          inputmode="numeric"
          autocomplete="off"
          maxlength="12"
          :aria-invalid="target === null"
          :aria-describedby="id + '-range'"
        />
        <span :id="id + '-range'" aria-live="polite">{{ range }}</span>
        <div class="quick">
          <template v-if="!mine && last <= 5">
            <button
              v-for="n in last"
              :key="n"
              type="button"
              @click="input = String(n)"
            >
              {{ n }}
            </button>
          </template>
          <template v-else>
            <button type="button" @click="input = '1'">Первая</button>
            <button v-if="mine" type="button" @click="input = String(mine)">
              Со мной
            </button>
            <button type="button" @click="input = String(last)">
              Последняя
            </button>
          </template>
        </div>
      </form>
    </template>
    <template #footer
      ><button type="submit" class="go" :form="id" :disabled="busy">
        Перейти
      </button></template
    >
  </BaseModal>
</template>

<style scoped lang="scss">
@use "@/styles/media" as *;

.pages,
.quick {
  display: flex;
  align-items: center;
  gap: 8px;
}
.pages {
  min-height: 50px;
  justify-content: space-between;
  padding: 5px 9px;
  border-radius: var(--fv-radius-md);
  background: var(--fv-color-bg-primary);
  font-size: 16px;
  font-weight: 500;
  &--bottom {
    margin-top: 24px;
  }
  &--summary {
    justify-content: center;
    color: var(--fv-color-text-secondary);
  }
}
button {
  border: 0;
  background: transparent;
  color: inherit;
  cursor: pointer;
  font: inherit;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 40px;
  border-radius: 12px;
}
button:disabled {
  opacity: 0.42;
  cursor: default;
}
.arrow {
  width: 40px;
  border-radius: 50%;
  flex: none;
}
.arrow:hover:not(:disabled),
.quick button:hover {
  background: var(--fv-color-bg-secondary);
}
.choose {
  color: var(--fv-color-link);
  gap: 7px;
  line-height: 1.25;
}
.jump {
  display: grid;
  gap: 10px;
  font-family: var(--fv-font-ui);
  color: var(--fv-color-text-secondary);
}
.jump input {
  width: 100%;
  padding: 0 15px;
  height: 52px;
  color: var(--fv-color-text-primary);
  background: var(--fv-color-bg-secondary);
  font: 500 19px var(--fv-font-ui);
  border-radius: 12px;
  border: 1px solid transparent;
}
.jump input:focus {
  outline: 2px solid var(--fv-color-accent);
}
.jump input[aria-invalid="true"] {
  outline-color: var(--fv-color-negative);
  border-color: var(--fv-color-negative);
}
.jump input[aria-invalid="true"] + span {
  color: var(--fv-color-negative);
}
.quick {
  flex-wrap: wrap;
  margin-top: 8px;
}
.quick button {
  padding: 0 12px;
  color: var(--fv-color-text-primary);
  border: 1px solid var(--fv-color-border);
  font-size: 14px;
}
.go {
  background: var(--fv-color-brand-button);
  color: white;
  min-height: 46px;
  width: 100%;
  font-weight: 500;
}
@include mediaMax(700px) {
  .pages {
    min-height: 46px;
    padding: 3px 5px;
    font-size: 14px;
    gap: 2px;
  }
}
</style>
