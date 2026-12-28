<script setup lang="ts">
import { computed, shallowRef, watch, defineAsyncComponent } from "vue";
import { useRouter } from "vue-router";
import BaseIcon from "@/components/BaseIcon/BaseIcon.vue";
import BaseModal from "@/components/BaseModal/BaseModal.vue";
import {
  DEFAULT_LAYOUTS,
  getLayouts,
  type LayoutPreferences,
} from "@/utils/userPreferences";
import LayoutSketch from "./LayoutSketch.vue";

const ListCollectionPicker = defineAsyncComponent(
  () => import("@/components/UserLists/ListCollectionPicker.vue")
);
const props = defineProps<{
  user?: (Partial<LayoutPreferences> & { id: string }) | null;
  disabled: boolean;
  error?: string;
}>();
const emit = defineEmits<{
  change: [patch: Partial<LayoutPreferences>];
  retry: [];
}>();
const router = useRouter();
const picking = shallowRef(false);
const current = computed(() => getLayouts(props.user));
const atDefaults = computed(() =>
  groups.every(
    (group) => current.value[group.key] === DEFAULT_LAYOUTS[group.key]
  )
);
const groups = [
  {
    key: "listsLayout",
    label: "Мои списки",
    path: "/library/lists",
    options: [
      ["COVERS", "Обложки", "Подборки с постерами"],
      ["COLUMNS", "Колонки", "Списки и фильмы рядом"],
    ],
  },
  {
    key: "listAddMode",
    label: "Добавление в список",
    path: "",
    options: [
      ["MULTIPLE", "Мультивыбор", "Отметить несколько списков"],
      ["QUICK", "В один клик", "Добавить сразу из панели"],
      ["INLINE", "В карточке", "Выбрать на странице фильма"],
    ],
  },
  {
    key: "actorsLayout",
    label: "Актёры",
    path: "/library/actors",
    options: [
      ["DIRECTORY", "По имени", "Указатель и фильмография"],
      ["FILMS", "По фильмам", "Актёрский состав фильма"],
    ],
  },
] as const;

watch(
  () => props.user?.id,
  () => {
    picking.value = false;
  }
);

function open(path: string): void {
  if (path) void router.push(path);
  else picking.value = true;
}

function selectMovie(movie: { id: string }): void {
  picking.value = false;
  void router.push({
    name: "detail",
    params: { id: movie.id },
    query: { openLists: "1" },
  });
}

function choose(
  event: Event,
  key: keyof LayoutPreferences,
  value: LayoutPreferences[keyof LayoutPreferences]
): void {
  if (props.disabled || current.value[key] === value) return;

  const target = event.currentTarget as HTMLInputElement;
  const previous = target
    .closest("fieldset")
    ?.querySelector<HTMLInputElement>(`input[value="${current.value[key]}"]`);

  if (previous) previous.checked = true;
  emit("change", { [key]: value });
}
</script>
<template>
  <section class="library-views" aria-label="Вид экранов медиатеки">
    <div class="layout-reset">
      <button
        class="restore-layouts"
        type="button"
        :disabled="disabled || atDefaults"
        aria-label="Вернуть виды трёх экранов по умолчанию"
        @click="emit('change', { ...DEFAULT_LAYOUTS })"
      >
        <BaseIcon
          name="ph:arrow-counter-clockwise"
          :width="17"
          :height="17"
        />По умолчанию
      </button>
    </div>
    <div v-if="error" role="alert" class="view-error">
      {{ error }}
      <button type="button" :disabled="disabled" @click="emit('retry')">
        Повторить
      </button>
    </div>
    <section v-for="group in groups" :key="group.key" class="layout-row">
      <div class="layout-heading">
        <h3 :id="group.key">{{ group.label }}</h3>
        <button
          type="button"
          :disabled="disabled"
          :aria-label="'Посмотреть экран «' + group.label + '»'"
          @click="open(group.path)"
        >
          Посмотреть<BaseIcon
            name="ph:arrow-up-right"
            :width="16"
            :height="16"
          />
        </button>
      </div>
      <fieldset
        class="layout-grid"
        :aria-labelledby="group.key"
        :disabled="disabled"
      >
        <label
          v-for="[value, label, hint] in group.options"
          :key="value"
          class="layout-option"
        >
          <input
            type="radio"
            :name="group.key"
            :value="value"
            :checked="current[group.key] === value"
            :aria-label="label"
            :aria-describedby="'hint-' + value"
            @change="choose($event, group.key, value)"
          />
          <LayoutSketch :mode="value" />
          <span class="layout-caption"
            ><strong>{{ label }}</strong
            ><small :id="'hint-' + value">{{ hint }}</small></span
          >
        </label>
      </fieldset>
    </section>
    <BaseModal v-if="picking && user" v-model="picking" hide-footer>
      <template #title>Выберите произведение</template>
      <template #body
        ><ListCollectionPicker
          :user-id="user.id"
          :included-ids="[]"
          @select="selectMovie"
      /></template>
    </BaseModal>
  </section>
</template>
<style scoped lang="scss">
@use "@/styles/media" as *;
.library-views {
  min-width: 0;
  color: var(--fv-color-text-primary);
}
.layout-reset,
.layout-heading,
.view-error {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}
.layout-reset {
  justify-content: flex-end;
  margin-bottom: 4px;
}
.library-views button,
.layout-option,
.layout-option input {
  scroll-margin-block: calc(var(--fv-topbar-height) + 12px) 76px;
}
.library-views button {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  border: 0;
  background: none;
  color: var(--fv-color-accent);
  padding: 0;
  cursor: pointer;
  font: 500 14px/20px var(--fv-font-ui);
  min-height: 40px;
}
.library-views button:disabled {
  cursor: default;
  color: var(--fv-color-text-tertiary);
}
.library-views button:focus-visible,
.layout-option:has(input:focus-visible) {
  outline: 2px solid var(--fv-color-accent);
  outline-offset: 3px;
}
.view-error {
  color: var(--fv-color-negative);
  padding: 4px 12px;
  border-radius: var(--fv-radius-sm);
  background: var(--fv-color-negative-soft);
}
.layout-row + .layout-row {
  border-top: 1px solid var(--fv-color-border);
  padding-top: 14px;
  margin-top: 22px;
}
.layout-heading {
  margin-bottom: 8px;
}
.layout-heading h3 {
  margin: 0;
  font: 500 17px/23px var(--fv-font-ui);
}
.layout-grid {
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: minmax(0, 1fr);
  margin: 0;
  padding: 0;
  min-width: 0;
  border: 0;
  gap: 12px;
}
.layout-option {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  grid-template-rows: auto 1fr;
  gap: 0 10px;
  align-items: start;
  min-width: 0;
  cursor: pointer;
  padding: 5px 5px 0;
  border-radius: 14px;
  border: 1px solid var(--fv-color-border);
}
.layout-option:has(input:checked) {
  background: var(--fv-color-accent-soft);
  border-color: var(--fv-color-accent);
}
.layout-option input {
  appearance: none;
  display: grid;
  place-items: center;
  grid-column: 1;
  grid-row: 2;
  height: 17px;
  width: 17px;
  border-radius: 50%;
  border: 1px solid var(--fv-color-text-tertiary);
  cursor: pointer;
  margin: 22px 0 0 10px;
  outline: none;
}
.layout-option input:checked {
  background: var(--fv-color-brand);
  border-color: var(--fv-color-brand);
}
.layout-option input:checked::before {
  content: "";
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: white;
}
.layout-option:has(input:disabled) {
  cursor: wait;
}
.layout-caption {
  min-width: 0;
  padding: 11px 6px 12px 0;
  overflow-wrap: anywhere;
}
.layout-caption strong {
  font: 500 16px/21px var(--fv-font-ui);
}
.layout-caption small {
  display: block;
  color: var(--fv-color-text-secondary);
  font-size: 13px;
  line-height: 17px;
  margin-top: 2px;
}
@include mediaMax(1000px) {
  .layout-grid {
    gap: 8px;
  }
  .layout-option {
    gap: 0 6px;
  }
  .layout-option input {
    margin-left: 3px;
  }
  .layout-caption strong {
    font-size: 14px;
  }
}
@include mediaMax(860px) {
  .layout-grid {
    grid-auto-flow: row;
  }
  .layout-option {
    grid-template-columns: auto minmax(0, 1fr) clamp(86px, 28vw, 126px);
    grid-template-rows: auto;
    align-items: center;
    padding: 5px 5px 5px 9px;
    min-height: 82px;
    gap: 0 8px;
  }
  .layout-option input,
  .layout-caption {
    grid-row: 1;
    margin: 0;
  }
  .layout-caption {
    grid-column: 2;
    padding: 4px 0;
  }
  .layout-caption small {
    font-size: 12px;
    line-height: 16px;
  }
  .layout-heading h3 {
    font-size: 16px;
  }
  .layout-heading button {
    font-size: 13px;
    min-height: 44px;
  }
}
@include mediaMax(374px) {
  .layout-heading button {
    font-size: 12px;
  }
  .layout-heading h3 {
    font-size: 15px;
  }
  .layout-heading button :deep(svg) {
    display: none;
  }
}
</style>
