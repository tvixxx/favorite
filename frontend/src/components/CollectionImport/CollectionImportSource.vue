<script setup lang="ts">
import { computed, shallowRef, useTemplateRef } from "vue";
import AppDisclosure from "@/components/AppDisclosure/AppDisclosure.vue";
import BaseIcon from "@/components/BaseIcon/BaseIcon.vue";
import { downloadCollectionFile } from "@/services/collectionFiles";
import { fileExample, type FileFormat } from "./import-document";

const props = defineProps<{
  filename: string;
  reading: boolean;
  checking: boolean;
  readable: string;
}>();
const source = defineModel<"text" | "file">("source", { required: true });
const content = defineModel<string>("content", { required: true });
const format = defineModel<FileFormat>("format", { required: true });
const emit = defineEmits<{
  file: [file: File];
  clear: [];
  toggleReadable: [];
  example: [format: FileFormat, version: 1 | 2];
}>();
const picker = useTemplateRef<HTMLInputElement>("picker");
const version = shallowRef<1 | 2>(1);
const formats = ["json", "csv"] as const;
const bytes = computed(() => new TextEncoder().encode(content.value).length);
const size = computed(() =>
  bytes.value < 1024
    ? bytes.value + " Б"
    : Math.ceil(bytes.value / 1024) + " КБ"
);
const disabled = computed(() => props.reading || props.checking);

function chooseFile(): void {
  const input = picker.value;

  if (!input) return;

  const file = input.files?.[0];

  input.value = "";
  if (file) emit("file", file);
}

function drop(event: DragEvent): void {
  const file = event.dataTransfer?.files[0];

  if (file && !disabled.value) emit("file", file);
}

function downloadExample(kind: FileFormat): void {
  const type = kind === "json" ? "application/json" : "text/csv;charset=utf-8";

  downloadCollectionFile(
    new Blob([fileExample(kind, version.value)], { type }),
    "favorite-collection-example-v" + version.value + "." + kind
  );
}
</script>
<template>
  <div class="source" @dragover.prevent @drop.prevent="drop">
    <div role="group" aria-label="Способ ввода" class="file-tabs">
      <button
        type="button"
        :disabled="reading"
        :aria-pressed="source === 'file'"
        @click="source = 'file'"
      >
        <BaseIcon name="ph:folder" :width="18" :height="18" />Файл
      </button>
      <button
        type="button"
        data-testid="import-text"
        :disabled="reading"
        :aria-pressed="source === 'text'"
        @click="source = 'text'"
      >
        <BaseIcon name="ph:text-align-left" :width="18" :height="18" />Вставить
        текст
      </button>
    </div>
    <input
      ref="picker"
      hidden
      type="file"
      accept=".csv,.json"
      :disabled="disabled"
      @change="chooseFile"
    />
    <template v-if="source === 'file'">
      <button
        v-if="!content"
        class="drop"
        type="button"
        aria-label="Выбрать файл"
        :disabled="disabled"
        @click="picker?.click()"
      >
        <span class="upload"
          ><BaseIcon name="ph:upload-simple" :width="28" :height="28"
        /></span>
        <strong>{{ reading ? "Читаем файл…" : "Выбрать файл" }}</strong>
        <span>CSV или JSON в кодировке UTF-8</span>
        <small>V1 до 32 КБ / V2 до 2 МиБ</small>
      </button>
      <div v-else class="file-info">
        <BaseIcon name="ph:stack" />
        <span
          ><strong :title="filename">{{
            filename || "Вставленный текст"
          }}</strong
          ><small>{{ format.toUpperCase() }} / {{ size }}</small></span
        >
        <button
          type="button"
          :disabled="disabled"
          aria-label="Выбрать другой файл"
          @click="picker?.click()"
        >
          <BaseIcon name="ph:folder" />
        </button>
        <button
          type="button"
          :disabled="disabled"
          aria-label="Удалить файл из формы"
          @click="emit('clear')"
        >
          <BaseIcon name="ph:x" />
        </button>
      </div>
    </template>
    <template v-else>
      <div class="formats">
        <div role="group" aria-label="Формат файла" class="file-tabs">
          <button
            v-for="kind in formats"
            type="button"
            :key="kind"
            :aria-pressed="format === kind"
            @click="format = kind"
          >
            {{ kind.toUpperCase() }}
          </button>
        </div>
        <button
          v-if="format === 'json'"
          type="button"
          data-testid="import-readable"
          class="file-button"
          :disabled="disabled || !content.trim()"
          :aria-pressed="!!readable"
          @click="emit('toggleReadable')"
        >
          {{ readable ? "Исходный текст" : "Читаемый JSON" }}
        </button>
      </div>
      <pre
        v-if="readable"
        data-testid="import-pretty"
        tabindex="0"
        aria-label="Читаемый JSON"
        >{{ readable }}</pre
      >
      <textarea
        v-else
        id="collection-import-content"
        v-model="content"
        :disabled="reading"
        aria-label="Содержимое файла"
        spellcheck="false"
        autocapitalize="off"
        :placeholder="
          format === 'json'
            ? 'Вставьте JSON с массивом movies'
            : 'title,isSerial,watchStatus'
        "
      ></textarea>
    </template>
    <div class="example">
      <span>{{
        source === "file" && !content
          ? "Нет файла под рукой?"
          : size + " / UTF-8"
      }}</span>
      <button
        v-if="!content.trim()"
        type="button"
        data-testid="import-example"
        class="file-button example-button"
        :disabled="disabled"
        @click="emit('example', format, 1)"
      >
        <BaseIcon name="ph:play" :width="18" :height="18" />Попробовать пример
      </button>
      <button
        v-else-if="source === 'file'"
        type="button"
        class="file-button"
        :disabled="disabled"
        @click="source = 'text'"
      >
        Посмотреть текст
      </button>
    </div>
    <AppDisclosure label="Правила и примеры" class="help">
      <div class="rules">
        <p>
          Выберите JSON или CSV с разделителем-запятой в кодировке UTF-8. Версия
          1 — до 32 КБ и 200 записей. Версия 2 — до 2 МиБ и 1000 записей.
        </p>
        <p>
          Импорт добавляет произведения из каталога Favorite. Названия сверяются
          без учёта регистра и лишних пробелов. Формат, указанные год и вид
          должны совпадать. Неизвестные произведения сначала добавьте в каталог.
        </p>
        <p>
          Существующие записи пропустим. Оценки, избранное и прогресс
          сохранятся. Ошибки и дубли в файле блокируют весь импорт.
        </p>
        <div class="file-tabs" role="group" aria-label="Версия примера">
          <button
            type="button"
            :aria-pressed="version === 1"
            @click="version = 1"
          >
            Версия 1
          </button>
          <button
            type="button"
            :aria-pressed="version === 2"
            @click="version = 2"
          >
            Версия 2
          </button>
        </div>
        <AppDisclosure
          v-for="kind in formats"
          :key="kind"
          :label="'Пример ' + kind.toUpperCase()"
        >
          <pre tabindex="0">{{ fileExample(kind, version) }}</pre>
          <div class="examples">
            <button
              v-if="!content.trim()"
              type="button"
              class="file-button"
              :disabled="disabled"
              @click="emit('example', kind, version)"
            >
              Использовать
            </button>
            <button
              type="button"
              class="file-button"
              :disabled="disabled"
              @click="downloadExample(kind)"
            >
              Скачать пример {{ kind.toUpperCase() }}
            </button>
          </div>
        </AppDisclosure>
        <p>
          <code>title</code> — название, <code>isSerial</code> — сериал или
          фильм. Для <code>isSerial</code>, <code>isFavorite</code>,
          <code>seeLater</code> укажите <code>true</code> (да) или
          <code>false</code> (нет).
        </p>
        <p>
          <code>watchStatus</code> — статус просмотра. NOT_STARTED — не начато,
          WATCHING — смотрю, COMPLETED — просмотрено, DROPPED — брошено.
        </p>
        <p>
          В версии 1 необязательны год, вид, избранное, «Позже» и оценка.
          <code>personalRate</code> — целое число от 0 до 10. У просмотренных
          сериалов прогресс заполняется до конца по данным каталога.
        </p>
        <p>
          Версия 2 сохраняет даты и прогресс без пересчёта. Значения 0 и null
          означают «без оценки» и сохраняются раздельно. В CSV версии 2 название
          начинается с защитного апострофа.
        </p>
      </div>
    </AppDisclosure>
  </div>
</template>
<style scoped lang="scss">
@use "@/styles/media" as *;
@use "@/styles/scrollbar" as *;
.source,
.rules {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--file-gap);
}
.drop {
  flex-direction: column;
  align-items: center;
  width: 100%;
  gap: 5px;
  border: 1.5px dashed
    color-mix(in srgb, var(--fv-color-accent) 46%, var(--fv-color-border));
  background: var(--file-hover);
  border-radius: 20px;
  min-height: 194px;
  padding: 18px 12px;
  color: var(--file-muted);
  font-weight: 400;
  strong {
    font: 700 18px/1.35 var(--fv-font-display);
    color: var(--fv-color-text-primary);
    letter-spacing: -0.03em;
  }
  small {
    font-size: 13px;
  }
  @include mediaHover {
    &:enabled:hover {
      border-color: var(--file-link);
      background: var(--file-active);
    }
  }
}
.upload {
  display: grid;
  place-items: center;
  width: 64px;
  height: 64px;
  margin-bottom: 8px;
  color: var(--file-link);
  background: var(--fv-color-bg-primary);
  border-radius: 20px;
  box-shadow: var(--fv-shadow-low);
}
.file-info,
.formats,
.example,
.examples {
  display: flex;
  align-items: center;
  gap: 12px;
  justify-content: space-between;
  flex-wrap: wrap;
}
.file-info {
  background: var(--fv-color-bg-secondary);
  border-radius: 16px;
  flex-wrap: nowrap;
  padding: 12px;
  gap: 8px;
}
.file-info span {
  min-width: 0;
  flex: 1;
}
.file-info strong,
.file-info small {
  display: block;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.file-info button {
  flex: none;
  padding: 0;
  width: var(--file-target);
  height: var(--file-target);
  background: var(--fv-color-bg-primary);
}
.example {
  color: var(--file-muted);
  font-size: 14px;
  gap: 12px;
}
.example-button {
  gap: 8px;
  color: var(--fv-color-text-primary);
  text-decoration: none;
}
.formats {
  gap: 6px;
}
.formats .file-tabs button {
  padding-inline: 10px;
}
textarea,
pre {
  box-sizing: border-box;
  display: block;
  width: 100%;
  background: var(--fv-color-bg-secondary);
  color: var(--fv-color-text-primary);
  padding: 14px 16px;
  overflow: auto;
  border: 1px solid var(--fv-color-border);
  border-radius: 16px;
  @include customScrollbar();
}
.source > pre,
textarea {
  height: clamp(128px, 26dvh, 242px);
  min-height: 100px;
  font: 400 14px/1.5 ui-monospace, Menlo, monospace;
}
textarea {
  resize: vertical;
}
.help {
  border-top: 1px solid var(--fv-color-border);
  padding-top: 8px;
  font-size: 14px;
}
.rules {
  color: var(--file-muted);
  gap: 12px;
}
.rules p {
  margin: 0;
}
.rules pre {
  max-height: 240px;
}
.examples {
  margin-top: 12px;
  justify-content: flex-end;
}
@include mediaMax(767.98px) {
  .drop {
    min-height: 161px;
    padding: 15px 8px;
  }
  .drop strong {
    font-size: 16px;
  }
  .upload {
    width: 48px;
    height: 48px;
    border-radius: 16px;
  }
  textarea {
    font-size: 16px;
  }
  .example {
    font-size: 13px;
  }
}
@include mediaMax(400px) {
  .example:has(.example-button) span {
    display: none;
  }
  .example-button {
    flex: 1;
  }
  .formats .file-tabs button {
    padding-inline: 8px;
  }
}
@include mediaMaxHeight(520px) {
  .drop {
    min-height: 92px;
    padding-block: 8px;
  }
  .upload {
    display: none;
  }
}
</style>
