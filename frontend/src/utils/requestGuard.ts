/** После нового запроса или сброса старый ответ не должен менять состояние. */
export function createRequestGuard() {
  let revision = 0;

  return {
    begin() {
      const current = ++revision;

      return () => current === revision;
    },
    invalidate() {
      revision++;
    },
  };
}

/** Для чтения страниц останавливаем и HTTP-запрос, и применение запоздалого результата. */
export function createAbortableRequestGuard() {
  let controller: AbortController | undefined;

  return {
    begin() {
      controller?.abort();
      controller = new AbortController();

      const { signal } = controller;

      return () => !signal.aborted;
    },
    get signal() {
      return controller?.signal;
    },
    invalidate() {
      controller?.abort();
      controller = undefined;
    },
  };
}
