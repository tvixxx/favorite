import { onScopeDispose } from "vue";
type Loader = () => Promise<unknown>;

const prepared = new WeakSet<Loader>();

export function useModuleIntent(
  load: Loader,
  enabled: () => boolean = () => true
) {
  let timer: ReturnType<typeof setTimeout> | undefined;

  function cancel() {
    clearTimeout(timer);
  }

  function prepare() {
    cancel();

    const connection = (
      navigator as Navigator & {
        connection?: { saveData?: boolean; effectiveType?: string };
      }
    ).connection;

    if (
      !enabled() ||
      prepared.has(load) ||
      navigator.onLine === false ||
      connection?.saveData ||
      connection?.effectiveType?.endsWith("2g")
    )
      return;
    prepared.add(load);
    void load().catch(() => prepared.delete(load));
  }

  function hover(event: PointerEvent) {
    cancel();
    if (event.pointerType !== "touch" && enabled() && !prepared.has(load))
      timer = setTimeout(prepare, 120);
  }

  onScopeDispose(cancel);

  return { prepare, hover, cancel };
}
