<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef, watch } from "vue";
import { useMediaQuery } from "@vueuse/core";
import BaseModal from "@/components/BaseModal/BaseModal.vue";
import BaseIcon from "@/components/BaseIcon/BaseIcon.vue";
import { useMainStore } from "@/state/state";
import { useUserMoviesStore } from "@/stores";
import { buildUserSearchParams } from "@/stores/userMovies/build-user-search-params";
import { downloadCollectionFile } from "@/services/collectionFiles";
import { getApiResponseMessage } from "@/services/api";
import { createRequestGuard } from "@/utils/requestGuard";
import CollectionExportSettings from "./CollectionExportSettings.vue";
import CollectionExportPreview from "./CollectionExportPreview.vue";
import { useExportSource } from "./useExportSource";

const props = defineProps<{ modelValue: boolean }>();
const emit = defineEmits<{ "update:modelValue": [value: boolean] }>();
const main = useMainStore();
const collection = useUserMoviesStore();
const format = ref<"json" | "csv" | "pdf">("json");
const scope = ref<"all" | "filtered" | "completed">("all");
const posters = ref(true);
const phase = ref<"idle" | "fetching" | "generating" | "handoff">("idle");
const busy = computed(() => phase.value !== "idle");
const error = ref("");
const notice = ref("");
const guard = createRequestGuard();
let controller: AbortController | undefined;
let printWindow: Window | null = null;
const filterParams = computed(() =>
  buildUserSearchParams(
    collection.filters,
    collection.searchQuery.trim() || undefined
  )
);
const hasFilters = computed(() => filterParams.value.size > 0);
const wide = useMediaQuery("(min-width: 901px)");
const showingPreview = shallowRef(false);
const visible = computed(
  () => props.modelValue && (showingPreview.value || wide.value)
);
const query = computed(() => {
  const params =
    scope.value === "filtered"
      ? new URLSearchParams(filterParams.value)
      : new URLSearchParams();

  params.set("format", format.value);
  params.set("scope", scope.value);

  return params.toString();
});
const source = useExportSource({
  query,
  visible,
  wide,
  userId: computed(() => main.userData?.id),
});
const progress = computed(() =>
  phase.value === "generating"
    ? "Создаём PDF…"
    : phase.value === "handoff"
    ? "Открываем файл…"
    : "Подготавливаем файл…"
);

watch(hasFilters, (enabled) => {
  if (!enabled && scope.value === "filtered") scope.value = "all";
});

watch([scope, posters], () => {
  error.value = "";
  notice.value = "";
});

function invalidate(): void {
  guard.invalidate();
  source.reset();
  showingPreview.value = false;
  controller?.abort();
  printWindow?.close();
  printWindow = null;
  phase.value = "idle";
  error.value = "";
  notice.value = "";
}

watch(
  () => props.modelValue,
  (open) => {
    if (!open) invalidate();
  }
);

watch(
  () => [main.sessionRevision, main.userData?.id],
  () => {
    invalidate();
    scope.value = "all";
    format.value = "json";
    posters.value = true;
    emit("update:modelValue", false);
  },
  { flush: "sync" }
);

watch(format, (value, previous) => {
  if (value === "pdf") scope.value = "completed";
  else if (previous === "pdf" && scope.value === "completed")
    scope.value = "all";
  error.value = "";
  notice.value = "";
});

onBeforeUnmount(invalidate);

async function save(print = false): Promise<void> {
  if (busy.value || !main.userData?.id) return;
  error.value = "";
  notice.value = "";
  if (print) {
    printWindow = window.open("", "_blank");
    if (!printWindow) {
      error.value =
        "Разрешите всплывающее окно для печати и повторите попытку.";

      return;
    }

    printWindow.opener = null;
    printWindow.document.title = "Подготовка PDF";
  }

  const isCurrent = guard.begin();

  controller = new AbortController();

  const signal = controller.signal;
  const userId = main.userData.id;
  const selectedFormat = format.value;

  phase.value = "fetching";
  try {
    const data = await source.load();

    if (!isCurrent() || main.userData?.id !== userId) return;
    if (data === null) {
      if (!visible.value)
        notice.value = "Нет произведений для выбранных условий.";
      printWindow?.close();
      printWindow = null;

      return;
    }

    if (selectedFormat === "pdf") {
      if (data instanceof Blob) throw new Error("Некорректный отчёт");

      const report = data;

      phase.value = "generating";

      const { createCollectionPdf } = await import("@/services/collectionPdf");

      if (!isCurrent()) return;

      const pdf = await createCollectionPdf(report, {
        posters: posters.value,
        timezone: main.userData?.timezone ?? "UTC",
        completedOnly: scope.value === "completed",
        signal,
      });

      if (!isCurrent() || signal.aborted) return;
      phase.value = "handoff";
      if (print && printWindow) {
        await pdf.print(printWindow);
        if (!isCurrent()) return;
        printWindow = null;
      } else
        downloadCollectionFile(
          pdf.blob,
          `favorite-collection-${report.exportedAt.slice(0, 10)}.pdf`
        );
      notice.value = pdf.missingPosters
        ? `Файл подготовлен. Недоступных постеров: ${pdf.missingPosters}. Вместо них использованы иллюстрированные обложки.`
        : print
        ? "Документ открыт для печати."
        : "Скачивание началось.";
    } else {
      if (!(data instanceof Blob)) throw new Error("Некорректный файл");
      phase.value = "handoff";
      downloadCollectionFile(
        data,
        `favorite-collection-${new Date()
          .toISOString()
          .slice(0, 10)}.${selectedFormat}`
      );

      notice.value = "Скачивание началось.";
    }
  } catch (cause) {
    if (isCurrent()) {
      if (!signal.aborted) {
        const message =
          getApiResponseMessage(cause) ||
          "Не удалось подготовить файл. Повторите попытку.";

        if (visible.value && source.data.value === undefined)
          source.failure.value = message;
        else error.value = message;
      }

      printWindow?.close();
      printWindow = null;
    }
  } finally {
    if (isCurrent()) phase.value = "idle";
  }
}
</script>
<template>
  <BaseModal
    :model-value="modelValue"
    class="collection-export"
    @update:model-value="emit('update:modelValue', $event ?? false)"
  >
    <template #title
      ><span class="title"
        ><BaseIcon name="ph:folder" :width="22" :height="22" />Скачать
        коллекцию</span
      ></template
    >
    <template #body>
      <div v-if="busy || notice || error" class="banner">
        <p class="file-note" :role="error ? 'alert' : 'status'">
          <BaseIcon
            :name="error ? 'ph:warning-circle' : busy ? 'ph:clock' : 'ph:info'"
          />{{ busy ? progress : error || notice }}
        </p>
      </div>
      <div
        v-if="!wide"
        class="file-tabs"
        role="group"
        aria-label="Режим просмотра"
      >
        <button
          type="button"
          :aria-pressed="!showingPreview"
          :disabled="busy"
          @click="showingPreview = false"
        >
          Настройки
        </button>
        <button
          type="button"
          :aria-pressed="showingPreview"
          :disabled="busy"
          @click="showingPreview = true"
        >
          Предпросмотр
        </button>
      </div>
      <div class="panes">
        <div v-show="wide || !showingPreview" class="pane settings">
          <CollectionExportSettings
            v-model:format="format"
            v-model:scope="scope"
            v-model:posters="posters"
            :total="collection.stats?.totalMovies"
            :filtered-total="hasFilters ? collection.totalCount : undefined"
            :completed="collection.stats?.totalCompleted"
            :disabled="busy"
          />
        </div>
        <div v-if="visible" class="pane preview" tabindex="0">
          <CollectionExportPreview
            :key="query"
            :data="source.data.value"
            :error="source.failure.value"
            :posters="posters"
            :format="format"
            :completed="scope === 'completed'"
            :timezone="main.userData?.timezone ?? 'UTC'"
            @retry="source.preview"
          />
        </div>
      </div>
    </template>
    <template #footer>
      <button
        type="button"
        class="file-button secondary"
        @click="emit('update:modelValue', false)"
      >
        {{ busy ? "Отменить" : "Закрыть" }}
      </button>
      <button
        v-if="format === 'pdf' && !busy"
        type="button"
        class="file-button print"
        aria-label="Открыть для печати"
        @click="save(true)"
      >
        Печать
      </button>
      <button
        type="button"
        class="file-button file-primary"
        :disabled="busy"
        @click="save()"
      >
        <BaseIcon name="ph:download-simple" :width="18" :height="18" />{{
          busy ? "Подготовка…" : "Скачать " + format.toUpperCase()
        }}
      </button>
    </template>
  </BaseModal>
</template>
<style lang="scss">
@use "../Collection/file-dialog" as *;
@use "@/styles/media" as *;
@use "@/styles/scrollbar" as *;

.modal-backdrop:has(> .collection-export) {
  padding: env(safe-area-inset-top) env(safe-area-inset-right) 0
    env(safe-area-inset-left);
}
.modal.collection-export {
  @include fileDialog;
  width: min(1080px, 94%);
  max-width: 100%;
  height: 100%;
  max-height: 100%;
  margin: 0 0 0 auto;
  border-radius: 26px 0 0 26px;
  .modal__header {
    padding-block: 19px;
    border-bottom: 1px solid var(--fv-color-border);
  }
  .modal__body {
    flex: 1;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    padding: 0;
  }
  .file-tabs {
    margin: 12px var(--file-pad);
    flex: none;
  }
  .modal__footer {
    padding-bottom: max(16px, env(safe-area-inset-bottom));
  }
  @include mediaMax(900px) {
    width: min(620px, 96%);
  }
  &.modal--sheet {
    width: 100%;
    height: calc(100% - 18px);
    max-height: calc(100% - 18px);
    margin: 0 auto;
    border-radius: 24px 24px 0 0;
    .modal__header {
      padding-block: 20px 9px;
    }
    .modal__footer:has(.print) .secondary {
      display: none;
    }
    .print {
      flex: 1;
    }
    .print + .file-primary {
      flex: 1.75;
    }
  }
  @include mediaMaxHeight(520px) {
    .file-tabs {
      margin-block: 4px;
    }
    &.modal--sheet {
      height: calc(100% - 6px);
      max-height: calc(100% - 6px);
    }
    .modal__header,
    &.modal--sheet .modal__header {
      padding-block: 8px 4px;
    }
  }
}
</style>
<style scoped lang="scss">
@use "@/styles/media" as *;
@use "@/styles/scrollbar" as *;
.title {
  display: flex;
  align-items: center;
  gap: 12px;
}
.title :deep(svg) {
  box-sizing: content-box;
  padding: 8px;
  color: var(--file-link);
  background: var(--file-active);
  border-radius: 13px;
}
.banner {
  padding: 10px var(--file-pad);
  flex: none;
  max-height: 24dvh;
  overflow: auto;
}
.panes {
  display: grid;
  grid-template-columns: 1fr 1.08fr;
  flex: 1;
  min-height: 0;
}
.pane {
  padding: 22px var(--file-pad) 30px;
  overflow: auto;
  overscroll-behavior: contain;
  min-width: 0;
  scrollbar-width: thin;
  @include customScrollbar();
}
.preview {
  background: var(--fv-color-bg-secondary);
  border-left: 1px solid var(--fv-color-border);
}
.preview:focus-visible {
  outline: 2px solid var(--fv-color-accent);
  outline-offset: -2px;
}
@include mediaMax(900px) {
  .panes {
    grid-template-columns: minmax(0, 1fr);
  }
  .pane {
    padding-block: 12px 22px;
  }
  .preview {
    border: 0;
  }
}
@include mediaMax(767.98px) {
  .title :deep(svg) {
    display: none;
  }
  .settings {
    padding-top: 8px;
  }
}
</style>
