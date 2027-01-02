import { shallowRef, watch, type Ref } from "vue";
import { getApiResponseMessage } from "@/services/api";
import {
  fetchCollectionFile,
  type CollectionReport,
} from "@/services/collectionFiles";

type ExportFile = Blob | CollectionReport | null;

export function useExportSource(options: {
  userId: Ref<string | undefined>;
  query: Ref<string>;
  visible: Ref<boolean>;
  wide: Ref<boolean>;
}) {
  const { userId, query, visible, wide } = options;
  const failure = shallowRef("");
  const data = shallowRef<ExportFile>();
  const files = new Map<string, ExportFile>();
  let pending: Promise<ExportFile> | undefined;
  let controller: AbortController | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function cancel(): void {
    clearTimeout(timer);
    controller?.abort();
    controller = undefined;
    pending = undefined;
    failure.value = "";
    data.value = undefined;
  }

  function reset(): void {
    cancel();
    files.clear();
  }

  // Один ответ на выбранные параметры для показа и скачивания. Храним только пока окно открыто.
  function load(): Promise<ExportFile> {
    clearTimeout(timer);

    const key = query.value;
    const owner = userId.value;

    if (!owner) return Promise.reject(new Error("Пользователь не выбран"));
    if (pending) return pending;
    if (files.has(key)) {
      data.value = files.get(key);

      return Promise.resolve(data.value ?? null);
    }

    failure.value = "";
    controller = new AbortController();

    const { signal } = controller;
    const params = new URLSearchParams(key);

    pending = fetchCollectionFile(owner, params, signal)
      .then((response) => {
        if (signal.aborted) throw new DOMException("Отменено", "AbortError");
        if (response !== null) {
          if (params.get("format") === "pdf") {
            if (response instanceof Blob || !Array.isArray(response.movies))
              throw new Error("Некорректный отчёт");
            if (!response.movies.length) response = null;
          } else if (!(response instanceof Blob))
            throw new Error("Некорректный файл");
        }

        files.set(key, response);
        data.value = response;

        return response;
      })
      .finally(() => {
        if (!signal.aborted) pending = undefined;
      });

    return pending;
  }

  async function preview(): Promise<void> {
    const request = load();
    const current = controller;

    try {
      await request;
    } catch (cause) {
      if (current === controller)
        failure.value =
          getApiResponseMessage(cause) || "Не удалось загрузить предпросмотр.";
    }
  }

  watch(query, cancel, { flush: "sync" });
  watch(
    [visible, query],
    ([show]) => {
      clearTimeout(timer);
      if (!show) return;
      if (wide.value) timer = setTimeout(preview, 450);
      else void preview();
    },
    { immediate: true }
  );

  return { data, failure, load, preview, reset };
}
