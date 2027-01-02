<script setup lang="ts">
import { computed, shallowRef, watch, defineAsyncComponent } from "vue";
import { useRouter } from "vue-router";
import BaseIcon from "@/components/BaseIcon/BaseIcon.vue";
import BaseModal from "@/components/BaseModal/BaseModal.vue";
import {
  DEFAULT_LAYOUTS,
  getLayouts,
  type LayoutPreferences,
  type UserPreferences,
} from "@/utils/userPreferences";
import LayoutSketch from "./LayoutSketch.vue";
import PreferenceError from "./PreferenceError.vue";

const ListCollectionPicker = defineAsyncComponent(
  () => import("@/components/UserLists/ListCollectionPicker.vue")
);
const props = defineProps<{
  user?: (Partial<LayoutPreferences> & { id: string }) | null;
  disabled: boolean;
  expanded: keyof UserPreferences | null;
  errorKey?: keyof UserPreferences | "defaults";
}>();
const emit = defineEmits<{
  change: [
    key: keyof LayoutPreferences | "defaults",
    patch: Partial<LayoutPreferences>
  ];
  toggle: [key: keyof LayoutPreferences];
  retry: [];
  cancel: [];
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
  emit("change", key, { [key]: value });
}
</script>
<template>
  <section class="library-views panel" aria-label="Вид экранов медиатеки">
    <div class="panel-heading">
      <h2>Вид медиатеки</h2>
      <button
        class="restore-layouts text-link"
        type="button"
        :disabled="disabled || atDefaults"
        aria-label="Вернуть виды трёх экранов по умолчанию"
        @click="emit('change', 'defaults', { ...DEFAULT_LAYOUTS })"
      >
        <BaseIcon name="ph:arrow-counter-clockwise" :width="17" :height="17" />
        По умолчанию
      </button>
    </div>
    <PreferenceError
      v-if="errorKey === 'defaults'"
      @retry="emit('retry')"
      @cancel="emit('cancel')"
    />

    <section v-for="group in groups" :key="group.key" class="layout-row">
      <button
        :id="group.key"
        type="button"
        class="layout-summary"
        :aria-expanded="expanded === group.key"
        :aria-controls="'options-' + group.key"
        :disabled="disabled"
        @click="emit('toggle', group.key)"
      >
        <LayoutSketch :mode="current[group.key]" />
        <span class="caption">
          <strong>{{ group.label }}</strong>
          <span>{{
            group.options.find(([value]) => value === current[group.key])?.[1]
          }}</span>
        </span>
        <BaseIcon
          :name="expanded === group.key ? 'ph:caret-up' : 'ph:caret-down'"
          :width="17"
          :height="17"
        />
      </button>
      <div
        v-show="expanded === group.key"
        :id="'options-' + group.key"
        class="choices"
      >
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
            <span class="caption">
              <strong>{{ label }}</strong>
              <small :id="'hint-' + value">{{ hint }}</small>
            </span>
            <span class="check" aria-hidden="true">
              <BaseIcon
                v-if="current[group.key] === value"
                name="ph:check-bold"
                :width="14"
                :height="14"
              />
            </span>
          </label>
        </fieldset>
        <div class="actions">
          <button
            type="button"
            class="text-link"
            :disabled="disabled"
            :aria-label="'Посмотреть экран «' + group.label + '»'"
            @click="open(group.path)"
          >
            <BaseIcon
              name="ph:arrow-up-right"
              :width="18"
              :height="18"
            />Посмотреть
          </button>
          <button
            type="button"
            class="primary"
            :disabled="disabled"
            @click="emit('toggle', group.key)"
          >
            Готово
          </button>
        </div>
      </div>
      <PreferenceError
        v-if="errorKey === group.key"
        @retry="emit('retry')"
        @cancel="emit('cancel')"
      />
    </section>
    <BaseModal
      v-if="picking && user"
      v-model="picking"
      class="layout-picker"
      hide-footer
    >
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

.restore-layouts {
  gap: 6px;
  &:disabled {
    color: var(--account-muted);
  }
}
.layout-row + .layout-row {
  border-top: 1px solid var(--fv-color-border);
}
.layout-summary {
  display: flex;
  align-items: center;
  justify-content: flex-start;
  width: 100%;
  gap: 15px;
  padding: 12px 0;
  text-align: left;
  color: inherit;
  border-radius: var(--fv-radius-sm);
  .sketch {
    width: 98px;
    height: 60px;
    flex: none;
  }
  strong {
    font-size: 16px;
    line-height: 1.3;
  }
  > svg {
    margin-left: auto;
    color: var(--account-muted);
  }
  &[aria-expanded="true"] {
    color: var(--account-link);
  }
  @include mediaHover {
    &:enabled:hover {
      color: var(--account-link);
      background: var(--account-active);
    }
  }
}
.caption {
  display: grid;
  min-width: 0;
  gap: 4px;
  span,
  small {
    font: 400 14px/1.4 var(--fv-font-ui);
    color: var(--account-muted);
  }
  small {
    font-size: 13px;
  }
}
.choices {
  padding: 2px 0 14px;
  scroll-margin-block: 86px;
}
.layout-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(126px, 100%), 1fr));
  min-width: 0;
  gap: 10px;
  padding: 0;
  border: 0;
}
.layout-option {
  position: relative;
  display: flex;
  flex-direction: column;
  min-width: 0;
  gap: 9px;
  padding: 7px;
  background: var(--fv-color-bg-secondary);
  border: 1.5px solid transparent;
  border-radius: var(--fv-radius-md);
  input {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    opacity: 0;
    z-index: 1;
    cursor: pointer;
  }
  .sketch {
    height: 82px;
  }
  .caption {
    padding: 0 3px 4px;
  }
  strong {
    font: 700 14px/19px var(--fv-font-ui);
  }
  &:has(input:checked) {
    border-color: var(--fv-color-accent);
    background: var(--account-active);
    .check {
      background: var(--fv-color-brand-button);
      border-color: var(--fv-color-bg-primary);
    }
  }
  &:has(input:disabled) {
    opacity: 0.7;
    input {
      cursor: wait;
    }
  }
  &:has(input:focus-visible) {
    outline: 2px solid var(--fv-color-accent);
    outline-offset: 2px;
  }
  @include mediaHover {
    &:has(input:enabled):hover {
      background: var(--account-active);
    }
  }
}
.check {
  position: absolute;
  right: 13px;
  top: 13px;
  display: grid;
  place-items: center;
  width: 22px;
  height: 22px;
  border: 2px solid #fff9;
  border-radius: 50%;
  color: white;
  background: #17182166;
}
.actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-top: 12px;
  .primary {
    min-width: 110px;
  }
}
@include mediaMax($desktopS - 0.02px) {
  .layout-summary strong {
    font-size: 15px;
  }
}
@include mediaMax($tablet - 0.02px) {
  .restore-layouts {
    gap: 4px;
    font-size: 13px;
  }
  .layout-summary {
    gap: 12px;
    padding: 9px 0;
    .sketch {
      width: 78px;
      height: 50px;
    }
    .caption {
      gap: 2px;
    }
  }
  .layout-grid {
    grid-template-columns: minmax(0, 1fr);
    gap: 7px;
  }
  .layout-option {
    display: grid;
    grid-template-columns: 88px minmax(0, 1fr) 22px;
    align-items: center;
    padding: 6px 9px 6px 6px;
    .sketch {
      height: 52px;
    }
    .caption {
      padding: 0;
      gap: 2px;
    }
  }
  .check {
    position: static;
    background: var(--fv-color-bg-primary);
    border-color: var(--fv-color-border);
  }
}
@include mediaMax(409px) {
  .restore-layouts svg {
    display: none;
  }
  .layout-option {
    grid-template-columns: 74px minmax(0, 1fr) 20px;
    gap: 7px;
  }
  .check {
    width: 20px;
    height: 20px;
  }
}
@include mediaMax($mobileXL - 0.02px) {
  .restore-layouts {
    font-size: 12px;
  }
  .layout-summary {
    gap: 8px;
    strong {
      font-size: 14px;
    }
    .sketch {
      width: 60px;
      height: 46px;
    }
  }
  .layout-option {
    grid-template-columns: 58px minmax(0, 1fr) 20px;
    gap: 6px;
    padding: 7px;
    .sketch {
      height: 48px;
    }
    small {
      font-size: 12px;
    }
  }
}
</style>
