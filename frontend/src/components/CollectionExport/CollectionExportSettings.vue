<script setup lang="ts">
import BaseIcon from "@/components/BaseIcon/BaseIcon.vue";
import AppDisclosure from "@/components/AppDisclosure/AppDisclosure.vue";

defineProps<{
  total?: number;
  filteredTotal?: number;
  completed?: number;
  disabled: boolean;
}>();

const format = defineModel<"json" | "csv" | "pdf">("format", {
  required: true,
});
const scope = defineModel<"all" | "filtered" | "completed">("scope", {
  required: true,
});
const posters = defineModel<boolean>("posters", { required: true });
const formats = [
  { value: "json", label: "Перенос в Favorite", icon: "ph:stack" },
  { value: "csv", label: "Excel и таблицы", icon: "ph:squares-four" },
  { value: "pdf", label: "Отправка и печать", icon: "ph:book-open-text" },
] as const;
</script>
<template>
  <section class="export-settings" aria-label="Настройки выгрузки">
    <fieldset :disabled="disabled">
      <legend class="file-heading">Формат файла</legend>
      <div class="formats">
        <label
          v-for="option in formats"
          :key="option.value"
          class="file-choice format"
          :class="option.value"
        >
          <input
            type="radio"
            name="collection-export-format"
            :value="option.value"
            v-model="format"
          />
          <span class="icon"
            ><BaseIcon :name="option.icon" :width="21" :height="21"
          /></span>
          <span
            ><strong>{{ option.value.toUpperCase() }}</strong
            ><small>{{ option.label }}</small></span
          >
        </label>
      </div>
    </fieldset>
    <fieldset :disabled="disabled">
      <legend class="file-heading">Какие произведения</legend>
      <label class="file-choice scope">
        <input
          type="radio"
          name="collection-export-scope"
          value="all"
          v-model="scope"
        />
        <i><BaseIcon name="ph:check-bold" :width="14" :height="14" /></i>
        <span
          >Вся коллекция<small v-if="filteredTotal !== undefined"
            >Независимо от фильтров</small
          ></span
        >
        <b>{{ total }}</b>
      </label>
      <label v-if="filteredTotal !== undefined" class="file-choice scope">
        <input
          type="radio"
          name="collection-export-scope"
          value="filtered"
          v-model="scope"
        />
        <i><BaseIcon name="ph:check-bold" :width="14" :height="14" /></i>
        <span>По текущим фильтрам<small>Включая все страницы</small></span
        ><b>{{ filteredTotal }}</b>
      </label>
      <label v-if="format === 'pdf'" class="file-choice scope">
        <input
          type="radio"
          name="collection-export-scope"
          value="completed"
          v-model="scope"
        />
        <i><BaseIcon name="ph:check-bold" :width="14" :height="14" /></i>
        Только просмотренное<b>{{ completed }}</b>
      </label>
    </fieldset>
    <div v-if="format === 'pdf'" class="poster-options">
      <label class="file-choice posters">
        <input
          type="checkbox"
          v-model="posters"
          :disabled="disabled"
          role="switch"
        />
        <BaseIcon name="ph:image" />С постерами<span class="switch"></span>
      </label>
      <p>Название, год, формат, оценка и дата завершения. Без отзывов.</p>
    </div>
    <div v-else class="contents">
      <AppDisclosure label="Что войдёт в файл">
        <p>
          Название, год, вид и формат произведения. Статус, оценка, избранное и
          «Позже». Сезон, серия и даты добавления, начала, завершения,
          последнего просмотра и отказа.
        </p>
      </AppDisclosure>
      <p>
        Версия 2 сохраняет прогресс и даты при обратном импорте. Без отзывов,
        списков и изображений.
      </p>
    </div>
  </section>
</template>
<style scoped lang="scss">
@use "@/styles/media" as *;
.export-settings {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-content: start;
  gap: var(--file-gap);
}
fieldset {
  padding: 0;
  border: 0;
  margin: 0;
  min-width: 0;
}
legend.file-heading {
  padding: 0;
  margin-bottom: 10px;
  border: 0;
}
.formats {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}
label.file-choice {
  position: relative;
  margin: 0;
}
input {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  opacity: 0;
  cursor: pointer;
  margin: 0;
}
input:disabled {
  cursor: default;
}
label:has(input:focus-visible) {
  outline: 2px solid var(--fv-color-accent);
  outline-offset: 2px;
}
label:has(input:disabled) {
  opacity: 0.6;
}
.format {
  flex-direction: column;
  justify-content: flex-start;
  align-items: flex-start;
  text-align: left;
  gap: 12px;
  padding: 14px;
  border: 1px solid var(--fv-color-border);
  border-radius: 16px;
}
.format:has(input:checked) {
  border-color: var(--file-link);
  background: var(--file-hover);
  box-shadow: inset 0 0 0 1px var(--file-link);
}
small,
p {
  display: block;
  color: var(--file-muted);
  font: 400 13px/1.42 var(--fv-font-ui);
  margin: 4px 0 0;
}
p {
  font-size: 14px;
}
.format strong {
  font-size: 15px;
}
.icon {
  display: grid;
  place-items: center;
  background: var(--file-active);
  color: var(--file-link);
  width: 38px;
  height: 38px;
  border-radius: 13px;
}
.csv .icon {
  background: var(--fv-color-positive-soft);
  color: var(--file-positive);
}
.pdf .icon {
  background: color-mix(
    in srgb,
    var(--fv-color-brand-button) 10%,
    var(--fv-color-bg-primary)
  );
  color: color-mix(
    in srgb,
    var(--fv-color-brand-button) 58%,
    var(--fv-color-bg-inverted)
  );
}
.scope,
.posters {
  display: flex;
  width: 100%;
  justify-content: flex-start;
  text-align: left;
  border-radius: 14px;
  gap: 10px;
  padding: 8px 12px;
}
.scope:has(input:checked) {
  background: var(--file-active);
}
.scope i {
  display: grid;
  place-items: center;
  flex: none;
  width: 20px;
  height: 20px;
  border: 1px solid var(--file-muted);
  border-radius: 50%;
  color: transparent;
}
.scope input:checked + i {
  color: var(--fv-color-text-inverted);
  background: var(--fv-color-bg-inverted);
  border-color: transparent;
}
.scope b,
.switch {
  margin-left: auto;
  flex: none;
}
.posters {
  padding-inline: 0;
}
.switch {
  display: flex;
  align-items: center;
  width: 43px;
  height: 26px;
  border: 1px solid var(--fv-color-border);
  padding: 3px;
  border-radius: 20px;
  background: var(--fv-color-bg-secondary);
}
.switch::before {
  content: "";
  width: 18px;
  height: 18px;
  background: var(--file-muted);
  border-radius: 50%;
}
input:checked ~ .switch {
  background: var(--fv-color-bg-inverted);
  justify-content: flex-end;
}
input:checked ~ .switch::before {
  background: var(--fv-color-text-inverted);
}
.contents {
  border-top: 1px solid var(--fv-color-border);
  padding-top: 8px;
}
.contents p {
  margin: 8px 0;
}
@include mediaHover {
  .format:hover:has(input:enabled),
  .scope:hover:has(input:enabled:not(:checked)) {
    background: var(--file-hover);
  }
}
@include mediaMax(767.98px) {
  .formats {
    gap: 7px;
  }
  .format {
    padding: 11px 6px;
    align-items: center;
    text-align: center;
    gap: 7px;
  }
  .format small {
    font-size: 12px;
    line-height: 1.2;
  }
  .icon {
    width: 32px;
    height: 32px;
    border-radius: 11px;
  }
  p {
    font-size: 13px;
  }
}
@include mediaMax(380px) {
  .format small {
    font-size: 11px;
  }
  .format strong {
    font-size: 14px;
  }
  .scope {
    padding-inline: 8px;
    gap: 7px;
    font-size: 13px;
  }
}
</style>
