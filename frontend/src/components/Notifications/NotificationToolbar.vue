<script setup lang="ts">
import { computed } from "vue";
import BaseIcon from "@/components/BaseIcon/BaseIcon.vue";
import NotificationSearch from "./NotificationSearch.vue";
import {
  systemCategories,
  type NotificationSection,
  type NotificationView,
} from "./center.types";

const props = defineProps<{
  section: NotificationSection;
  disabled: boolean;
}>();
const query = defineModel<string>("query", { required: true });
const view = defineModel<NotificationView>("view", { required: true });
const kind = defineModel<string>("kind", { required: true });
const category = defineModel<string>("category", { required: true });
const unreadOnly = defineModel<boolean>("unreadOnly", { required: true });

const views = [
  { id: "list", label: "Список", icon: "ph:text-align-left" },
  { id: "compact", label: "Компактно", icon: "ph:rows" },
  { id: "grid", label: "Карточки", icon: "ph:squares-four" },
] as const;
const kinds = [
  { id: "", label: "Все события" },
  { id: "chat", label: "Сообщения" },
  { id: "friends", label: "Дружба" },
];
const options = computed(() =>
  props.section === "people" ? kinds : systemCategories
);
const selection = computed({
  get: () => (props.section === "people" ? kind.value : category.value),
  set: (value: string) => {
    if (props.section === "people") kind.value = value;
    else category.value = value;
  },
});
const caption = computed(
  () => options.value.find((option) => option.id === selection.value)?.label
);
</script>
<template>
  <div class="notification-toolbar">
    <div class="controls">
      <NotificationSearch
        v-model="query"
        label="Поиск по событиям"
        placeholder="Поиск событий"
      />
      <div class="views" role="group" aria-label="Вид событий">
        <button
          v-for="option in views"
          :key="option.id"
          type="button"
          :aria-label="option.label"
          :title="option.label"
          :aria-pressed="view === option.id"
          @click="view = option.id"
        >
          <BaseIcon :name="option.icon" :width="18" :height="18" />
        </button>
      </div>
    </div>
    <div class="limits">
      <div
        v-if="section === 'people'"
        class="filters"
        role="group"
        aria-label="Фильтр событий"
      >
        <button
          v-for="option in kinds"
          :key="option.id"
          type="button"
          :disabled="disabled"
          :aria-pressed="kind === option.id"
          @click="kind = option.id"
        >
          {{ option.id ? option.label : "Все" }}
        </button>
      </div>
      <label class="picker">
        <BaseIcon name="ph:sliders-horizontal" :width="18" :height="18" />
        <span>{{ caption }}</span
        ><BaseIcon name="ph:caret-down" :width="16" :height="16" />
        <select
          v-model="selection"
          :disabled="disabled"
          aria-label="Фильтр событий"
        >
          <option v-for="option in options" :key="option.id" :value="option.id">
            {{ option.label }}
          </option>
        </select>
      </label>
      <button
        class="only"
        type="button"
        :aria-pressed="unreadOnly"
        :disabled="disabled"
        @click="unreadOnly = !unreadOnly"
      >
        <BaseIcon
          :name="unreadOnly ? 'ph:check-circle' : 'ph:envelope-simple'"
          :width="18"
          :height="18"
        />Непрочитанные
      </button>
    </div>
  </div>
</template>
<style scoped lang="scss">
@use "@/styles/media" as *;
.notification-toolbar {
  display: grid;
  gap: 10px;
  margin-bottom: 14px;
}
.controls,
.limits,
.views,
.filters {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}
.limits {
  flex-wrap: wrap;
}
.views,
.filters {
  background: var(--fv-color-bg-secondary);
  border-radius: 24px;
  padding: 3px;
  gap: 3px;
  flex: none;
  color: var(--muted);
}
.views button {
  padding: 0;
  width: var(--target);
}
.views button[aria-pressed="true"],
.filters button[aria-pressed="true"] {
  background: var(--fv-color-bg-inverted);
  color: var(--fv-color-text-inverted);
  font-weight: 700;
}
.only {
  margin-left: auto;
  border: 1px solid var(--fv-color-border);
  padding: 6px 12px;
}
.only[aria-pressed="true"] {
  background: var(--selected);
  border-color: transparent;
}
.picker {
  display: none;
}
@container (max-width:620px) {
  .controls,
  .limits {
    gap: 6px;
  }
  .views,
  .filters {
    gap: 1px;
    padding: 2px;
  }
  .only,
  .filters button {
    font-size: 13px;
    padding: 6px 10px;
  }
  .filters {
    max-width: 100%;
    flex-wrap: wrap;
  }
}
@include mediaMax(767.98px) {
  .notification-toolbar {
    gap: 7px;
    margin-bottom: 10px;
  }
  .filters {
    display: none;
  }
  .limits {
    display: grid;
    grid-template-columns: 1fr auto;
  }
  .picker {
    display: flex;
    align-items: center;
    position: relative;
    gap: 7px;
    min-width: 0;
    min-height: var(--target);
    padding: 6px 12px;
    border-radius: 24px;
    background: var(--fv-color-bg-secondary);
    font: 500 14px/1.2 var(--fv-font-ui);
    span {
      flex: 1;
    }
    select {
      position: absolute;
      inset: 0;
      cursor: pointer;
      opacity: 0;
      width: 100%;
      height: 100%;
      font-size: 16px;
    }
    &:focus-within {
      outline: 2px solid var(--fv-color-accent);
    }
  }
}
@container (max-width:365px) {
  .picker {
    font-size: 13px;
    padding-inline: 9px;
  }
  .picker :deep(svg:first-child) {
    display: none;
  }
}
@container (max-width:310px) {
  .picker {
    font-size: 12px;
    gap: 2px;
  }
  .only {
    padding-inline: 7px;
    font-size: 12px;
  }
  .only :deep(svg) {
    display: none;
  }
}
</style>
