<script setup lang="ts">
import {
  computed,
  nextTick,
  onBeforeUnmount,
  ref,
  shallowRef,
  useTemplateRef,
  watch,
} from "vue";
import BaseModal from "@/components/BaseModal/BaseModal.vue";
import BaseIcon from "@/components/BaseIcon/BaseIcon.vue";
import api, { getApiResponseMessage } from "@/services/api";
import { useMainStore } from "@/state/state";
import { friendlyRequestError, getRequestStatus } from "@/utils/friendlyError";
import { createRequestGuard } from "@/utils/requestGuard";
import { trackUsage } from "@/services/usage";
import CollectionImportSource from "./CollectionImportSource.vue";
import CollectionImportReview from "./CollectionImportReview.vue";
import {
  fileExample,
  validate,
  MAX_BYTES,
  type FileFormat,
  type Preview,
} from "./import-document";

const props = defineProps<{ modelValue: boolean }>();
const emit = defineEmits<{
  "update:modelValue": [value: boolean];
  imported: [];
}>();
const main = useMainStore();
const format = ref<"json" | "csv">("json");
const content = ref("");
const source = shallowRef<"file" | "text">("file");
const step = shallowRef<"input" | "review" | "confirm">("input");
const body = useTemplateRef<HTMLElement>("body");
const alert = useTemplateRef<HTMLElement>("alert");
const changed = shallowRef(false);
const filename = ref("");
const readable = ref("");
const error = ref("");
const matches = ref<Record<number, string>>({});
const selectedMatches = computed(() =>
  Object.entries(matches.value)
    .filter(([, movieId]) => movieId)
    .map(([row, movieId]) => ({ row: Number(row), movieId }))
);

type ImportState =
  | { phase: "editing" | "reading" | "checking" }
  | { phase: "review"; preview: Preview }
  | {
      phase: "ready" | "importing";
      preview: Preview & { proof: string };
      inputKey: string;
      expires: number;
    }
  | { phase: "complete"; result: { added: number; skipped: number } };

const state = shallowRef<ImportState>({ phase: "editing" });
const preview = computed(() =>
  "preview" in state.value ? state.value.preview : null
);
const result = computed(() =>
  state.value.phase === "complete" ? state.value.result : null
);
const busy = computed(() => {
  switch (state.value.phase) {
    case "reading":
      return "file";
    case "checking":
      return "check";
    case "importing":
      return "import";
    default:
      return null;
  }
});
let controller: AbortController | undefined;
const requests = createRequestGuard();

const canImport = computed(
  () => state.value.phase === "ready" && state.value.inputKey === inputKey()
);
const seconds = shallowRef(0);
const remaining = computed(() =>
  seconds.value
    ? Math.floor(seconds.value / 60) +
      ":" +
      String(seconds.value % 60).padStart(2, "0")
    : ""
);
const currentStep = computed(() =>
  step.value === "input" ? 0 : step.value === "review" ? 1 : 2
);
const steps = ["Файл", "Проверка", "Итог"];

function invalidate(): void {
  requests.invalidate();
  controller?.abort();
  state.value = { phase: "editing" };
  step.value = "input";
  changed.value = false;
  error.value = "";
}

function clear(): void {
  invalidate();
  content.value = "";
  filename.value = "";
  matches.value = {};
  readable.value = "";
  source.value = "file";
}

function expire(): void {
  invalidate();
  source.value = "text";
  error.value = "Срок проверки истёк. Проверьте файл ещё раз.";
}

watch(
  () => (state.value.phase === "ready" ? state.value.expires : 0),
  (until, _, onCleanup) => {
    if (!until) {
      seconds.value = 0;

      return;
    }

    const tick = () => {
      seconds.value = Math.max(0, Math.ceil((until - Date.now()) / 1000));
      if (!seconds.value) expire();
    };

    tick();

    const timer = window.setInterval(tick, 1000);

    onCleanup(() => window.clearInterval(timer));
  }
);

watch(
  [format, content],
  () => {
    matches.value = {};
    filename.value = "";
    readable.value = "";
    invalidate();
  },
  { flush: "sync" }
);

watch(
  () => main.sessionRevision,
  () => {
    clear();
    emit("update:modelValue", false);
  },
  { flush: "sync" }
);

watch(
  () => props.modelValue,
  (open) => {
    if (!open) invalidate();
  }
);

watch(
  [step, error, result],
  async () => {
    await nextTick();

    const container = body.value?.closest(".modal__body");

    if (container) container.scrollTop = 0;
    if (error.value) alert.value?.focus({ preventScroll: true });
    else if (step.value !== "input" || result.value)
      body.value?.focus({ preventScroll: true });
  },
  { flush: "post" }
);

onBeforeUnmount(() => {
  requests.invalidate();
  controller?.abort();
});

function close(): void {
  if (busy.value !== "import") emit("update:modelValue", false);
}

function useExample(kind: FileFormat, version: 1 | 2): void {
  if (content.value.trim() || busy.value) return;
  format.value = kind;
  content.value = fileExample(kind, version);
  source.value = "text";
  void nextTick(() => body.value?.querySelector("textarea")?.focus());
}

async function edit(row?: number): Promise<void> {
  step.value = "input";
  source.value = "text";
  readable.value = "";
  error.value = "";
  await nextTick();

  const area = body.value?.querySelector("textarea");

  if (!area) return;

  area.focus({ preventScroll: true });

  const title = row
    ? preview.value?.rows.find((item) => item.row === row)?.title
    : undefined;

  if (!row || !title) return;

  let start = 0;

  for (let i = 1; i < row; i++) {
    const index = area.value.indexOf(
      format.value === "csv" ? "\n" : '"title"',
      start
    );

    if (index < 0) return;
    start = index + 1;
  }

  if (format.value === "csv") start = area.value.indexOf("\n", start) + 1;
  else start = area.value.indexOf('"title"', start) + 7;

  const index = area.value.indexOf(title, start);

  if (index >= 0) area.setSelectionRange(index, index + title.length);
}

function inputKey(): string {
  return (
    format.value +
    "\n" +
    content.value +
    "\n" +
    JSON.stringify(selectedMatches.value)
  );
}

function chooseMatch(row: number, movieId: string): void {
  matches.value = {
    ...matches.value,
    [row]: movieId,
  };

  changed.value = true;
  if (preview.value) {
    state.value = {
      phase: "review",
      preview: { ...preview.value, proof: null, valid: false },
    };
  }
}

function toggleReadable(): void {
  error.value = "";
  if (readable.value) {
    readable.value = "";

    return;
  }

  try {
    if (new TextEncoder().encode(content.value).length > MAX_BYTES)
      throw new Error("Файл должен быть не больше 2 МиБ");
    readable.value = JSON.stringify(
      JSON.parse(content.value.replace(/^\ufeff/, "")),
      null,
      2
    );
  } catch {
    error.value =
      "Не удалось представить JSON. Проверьте его синтаксис и размер файла.";
  }
}

async function chooseFile(file: File): Promise<void> {
  if (busy.value) return;
  invalidate();

  const current = requests.begin();

  state.value = { phase: "reading" };
  try {
    const extension = file.name.split(".").at(-1)?.toLowerCase();

    if (extension !== "csv" && extension !== "json")
      throw new Error("Выберите файл .csv или .json");
    if (file.size > MAX_BYTES)
      throw new Error("Файл должен быть не больше 2 МиБ");

    const bytes = await file.arrayBuffer();
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);

    if (!text.trim()) throw new Error("В файле нет данных.");
    if (current()) {
      matches.value = {};
      readable.value = "";
      source.value = "file";
      format.value = extension;
      content.value = text;
      filename.value = file.name;
    }
  } catch (cause) {
    if (current())
      error.value =
        cause instanceof TypeError
          ? "Сохраните файл в кодировке UTF-8"
          : (cause as Error).message;
  } finally {
    if (current()) state.value = { phase: "editing" };
  }
}

async function check(): Promise<void> {
  if (busy.value || !main.userData?.id) return;
  invalidate();
  try {
    validate(format.value, content.value);
  } catch (cause) {
    error.value = (cause as Error).message;

    return;
  }

  const current = requests.begin();
  const key = inputKey();

  state.value = { phase: "checking" };
  controller = new AbortController();
  try {
    const response = await api.post<Preview>(
      `/users/${main.userData.id}/movies/import/check`,
      {
        format: format.value,
        content: content.value,
        ...(selectedMatches.value.length
          ? { matches: selectedMatches.value }
          : {}),
      },
      { signal: controller.signal, timeout: 15000 }
    );

    if (current() && key === inputKey()) {
      const data = response.data;

      state.value =
        data.valid && data.proof && data.ready > 0
          ? {
              phase: "ready",
              preview: { ...data, proof: data.proof },
              inputKey: key,
              expires: Date.now() + 600000,
            }
          : { phase: "review", preview: data };

      step.value = "review";
    }
  } catch (cause) {
    if (current()) {
      state.value = { phase: "editing" };
      error.value = getApiResponseMessage(cause) ?? friendlyRequestError(cause);
    }
  }
}

async function commit(): Promise<void> {
  const checked = state.value;

  if (
    step.value !== "confirm" ||
    checked.phase !== "ready" ||
    !main.userData?.id ||
    checked.inputKey !== inputKey()
  )
    return;
  if (Date.now() >= checked.expires) {
    expire();

    return;
  }

  try {
    validate(format.value, content.value);
  } catch (cause) {
    invalidate();
    error.value = (cause as Error).message;

    return;
  }

  const current = requests.begin();

  state.value = { ...checked, phase: "importing" };
  error.value = "";
  controller = new AbortController();
  try {
    const response = await api.post<{ added: number; skipped: number }>(
      `/users/${main.userData.id}/movies/import`,
      {
        format: format.value,
        content: content.value,
        ...(selectedMatches.value.length
          ? { matches: selectedMatches.value }
          : {}),
        proof: checked.preview.proof,
      },
      { signal: controller.signal, timeout: 30000 }
    );

    if (current()) {
      state.value = { phase: "complete", result: response.data };
      if (response.data.added > 0)
        trackUsage(`/users/${main.userData.id}/movies/import`, "POST");
      emit("imported");
    }
  } catch (cause) {
    if (current()) {
      if ([400, 409].includes(getRequestStatus(cause) ?? 0)) {
        invalidate();
        source.value = "text";
      } else state.value = checked;

      error.value = getApiResponseMessage(cause) ?? friendlyRequestError(cause);
    }
  }
}
</script>
<template>
  <BaseModal
    :model-value="modelValue"
    class="import-dialog"
    @update:model-value="close"
  >
    <template #title>Импорт коллекции</template>
    <template #body>
      <div ref="body" class="collection-import" tabindex="-1">
        <p
          v-if="error"
          ref="alert"
          role="alert"
          tabindex="-1"
          class="file-note"
        >
          <BaseIcon name="ph:warning-circle" />{{ error }}
        </p>
        <ol class="steps" aria-label="Этапы импорта">
          <li
            v-for="(label, index) in steps"
            :key="label"
            :aria-current="index === currentStep ? 'step' : undefined"
            :class="{ done: index < currentStep || result }"
          >
            <span
              ><BaseIcon
                v-if="index < currentStep || result"
                name="ph:check-bold"
                :width="14"
                :height="14"
              /><template v-else>{{ index + 1 }}</template></span
            >{{ label }}
          </li>
        </ol>
        <CollectionImportSource
          v-if="step === 'input'"
          v-model:source="source"
          v-model:content="content"
          v-model:format="format"
          :filename="filename"
          :readable="readable"
          :checking="busy === 'check'"
          :reading="busy === 'file'"
          @example="useExample"
          @clear="clear"
          @file="chooseFile"
          @toggle-readable="toggleReadable"
        />
        <CollectionImportReview
          v-else-if="step === 'review' && preview"
          :preview="preview"
          :changed="changed"
          :matches="matches"
          :remaining="remaining"
          @match="chooseMatch"
          @edit="edit"
        />
        <section
          v-else-if="result || preview"
          class="final"
          :role="result ? 'status' : undefined"
        >
          <span class="symbol" :class="{ success: result }"
            ><BaseIcon
              :name="result ? 'ph:check' : 'ph:shield-check'"
              :width="30"
              :height="30"
          /></span>
          <h4>{{ result ? "Импорт завершён" : "Добавить в коллекцию?" }}</h4>
          <p>
            {{
              result
                ? "Коллекция обновлена."
                : "Существующие оценки и прогресс не изменятся."
            }}
          </p>
          <div class="receipt">
            <template v-if="result"
              ><p>
                Добавлено: <strong>{{ result.added }}</strong>
              </p>
              <p>
                Пропущено: <strong>{{ result.skipped }}</strong>
              </p></template
            >
            <template v-else-if="preview"
              ><p>
                Добавим <strong>{{ preview.ready }}</strong>
              </p>
              <p>
                Пропустим <strong>{{ preview.existing }}</strong>
              </p>
              <p v-if="remaining">
                Проверка действует ещё <time>{{ remaining }}</time>
              </p></template
            >
          </div>
          <details v-if="preview">
            <summary>
              Что добавим
              <BaseIcon name="ph:caret-down" :width="16" :height="16" />
            </summary>
            <p
              v-for="item in preview.rows.filter(
                (row) => row.status === 'ready'
              )"
              :key="item.row"
            >
              {{ item.title }}
            </p>
          </details>
        </section>
      </div>
    </template>
    <template #footer>
      <template v-if="result">
        <button type="button" class="file-button" @click="clear">
          Новый файл
        </button>
        <button type="button" class="file-button file-primary" @click="close">
          Готово
        </button>
      </template>
      <template v-else-if="step === 'confirm'">
        <button
          type="button"
          data-testid="import-back"
          class="file-button"
          :disabled="!!busy"
          @click="
            step = 'review';
            error = '';
          "
        >
          Назад
        </button>
        <button
          type="button"
          data-testid="import-commit"
          class="file-button file-primary"
          :disabled="!canImport"
          @click="commit"
        >
          {{
            busy
              ? "Добавляем…"
              : error
              ? "Повторить"
              : "Импортировать " + preview?.ready
          }}
        </button>
      </template>
      <template v-else>
        <button
          v-if="step === 'review'"
          data-testid="import-edit"
          type="button"
          class="file-button"
          @click="edit()"
        >
          Изменить
        </button>
        <button v-else type="button" class="file-button" @click="close">
          {{ busy ? "Отменить" : "Закрыть" }}
        </button>
        <button
          v-if="step === 'input' && canImport"
          type="button"
          class="file-button file-primary"
          data-testid="import-results"
          @click="step = 'review'"
        >
          К результату
        </button>
        <button
          v-else-if="canImport"
          type="button"
          class="file-button file-primary"
          data-testid="import-continue"
          @click="step = 'confirm'"
        >
          Продолжить<BaseIcon name="ph:arrow-right" :width="18" :height="18" />
        </button>
        <button
          v-else-if="step === 'review' && preview?.valid && !preview.ready"
          type="button"
          class="file-button file-primary"
          @click="close"
        >
          Закрыть
        </button>
        <button
          v-else
          type="button"
          data-testid="import-check"
          class="file-button file-primary"
          :disabled="!!busy"
          @click="check"
        >
          <BaseIcon
            v-if="step === 'input' && !busy"
            name="ph:checks"
            :width="18"
            :height="18"
          />
          {{
            busy === "check"
              ? "Проверяем…"
              : busy === "file"
              ? "Читаем…"
              : step === "review"
              ? "Проверить ещё раз"
              : "Проверить"
          }}
        </button>
      </template>
    </template>
  </BaseModal>
</template>
<style lang="scss">
@use "../Collection/file-dialog" as *;
@use "@/styles/media" as *;
.modal.import-dialog {
  @include fileDialog;
  max-width: min(592px, 100%);
  max-height: min(850px, 100%);
  &.modal--sheet {
    max-width: 100%;
    max-height: calc(100% - 26px);
  }
  @include mediaMaxHeight(520px) {
    max-height: 100%;
    &.modal--sheet {
      max-height: calc(100% - 6px);
    }
  }
}
</style>
<style scoped lang="scss">
@use "@/styles/media" as *;
.collection-import {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--file-gap);
  outline: none;
}
.steps {
  list-style: none;
  padding: 0;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
  margin: 2px 0;
}
.steps li {
  display: flex;
  align-items: center;
  gap: 7px;
  color: var(--file-muted);
  font: 500 13px/20px var(--fv-font-ui);
  border-top: 3px solid var(--fv-color-border);
  padding-top: 10px;
}
.steps span {
  width: 24px;
  height: 24px;
  display: grid;
  place-items: center;
  flex: none;
  font: 700 12px/1 var(--fv-font-ui);
  border-radius: 8px;
  background: var(--fv-color-bg-secondary);
}
.steps [aria-current],
.steps .done {
  color: inherit;
  border-color: var(--fv-color-brand-button);
}
.steps [aria-current] span {
  background: var(--fv-color-bg-inverted);
  color: var(--fv-color-text-inverted);
}
.steps .done span,
.symbol.success {
  color: var(--file-positive);
  background: var(--fv-color-positive-soft);
}
.final {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  justify-items: center;
  text-align: center;
  gap: 13px;
  padding: 12px 0;
}
.symbol {
  width: 60px;
  height: 60px;
  display: grid;
  place-items: center;
  background: var(--file-active);
  color: var(--file-link);
  border-radius: 20px;
}
h4 {
  font: 700 21px/1.26 var(--fv-font-display);
  color: inherit;
  margin: 0;
  letter-spacing: -0.03em;
}
.final p {
  font-size: 14px;
  color: var(--file-muted);
  margin: 0;
}
.receipt,
details {
  width: 100%;
  text-align: left;
}
.receipt {
  border-radius: 16px;
  background: var(--fv-color-bg-secondary);
  padding: 4px 16px;
}
.receipt p,
summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 11px 0;
  gap: 6px;
}
.receipt p + p {
  border-top: 1px solid var(--fv-color-border);
}
.receipt strong,
time {
  color: var(--fv-color-text-primary);
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}
summary {
  cursor: pointer;
  min-height: var(--file-target);
  font-weight: 500;
  list-style: none;
}
summary::-webkit-details-marker {
  display: none;
}
details[open] :deep(svg) {
  transform: rotate(180deg);
}
@include mediaMax(767.98px) {
  .steps {
    gap: 6px;
  }
  .steps li {
    gap: 5px;
    padding-top: 7px;
  }
  .steps span {
    width: 22px;
    height: 22px;
  }
}
@include mediaMax(380px) {
  .steps li {
    font-size: 12px;
    gap: 4px;
  }
}
@include mediaMaxHeight(520px) {
  .steps li {
    padding-top: 4px;
  }
  .steps span,
  .symbol {
    display: none;
  }
  .final {
    padding: 0;
  }
}
</style>
