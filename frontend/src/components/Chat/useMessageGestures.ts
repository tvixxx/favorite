import { onScopeDispose } from "vue";
import { canSwipeBack } from "./chat-model";

export function useMessageGestures(
  open: (id: string) => void,
  back: () => void
) {
  let start:
    | {
        x: number;
        y: number;
        id?: string;
        at: number;
        moved: boolean;
        held: boolean;
      }
    | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function reset(): void {
    clearTimeout(timer);
    start = undefined;
  }

  function hold(): void {
    if (!start?.id || start.moved || start.held) return;
    start.held = true;
    open(start.id);
  }

  function touchStart(event: TouchEvent): void {
    reset();
    if (event.touches.length !== 1) return;

    const point = event.touches[0];
    const target = event.target;
    const id =
      target instanceof Element
        ? target.closest<HTMLElement>("[data-chat-message]")?.dataset
            .chatMessage
        : undefined;

    start = {
      x: point.clientX,
      y: point.clientY,
      id,
      at: event.timeStamp,
      moved: false,
      held: false,
    };

    if (id) timer = setTimeout(hold, 480);
  }

  function touchMove(event: TouchEvent): void {
    if (event.touches.length !== 1) {
      reset();

      return;
    }

    if (!start) return;

    const point = event.touches[0];

    if (Math.hypot(point.clientX - start.x, point.clientY - start.y) > 10) {
      start.moved = true;
      clearTimeout(timer);
    }
  }

  function touchEnd(event: TouchEvent): void {
    if (!start) return;

    const point = event.changedTouches[0];
    const dx = point.clientX - start.x,
      dy = point.clientY - start.y;

    if (Math.hypot(dx, dy) > 10) start.moved = true;
    if (event.timeStamp - start.at >= 480) hold();

    const swipe = !start.held && canSwipeBack(dx, dy);

    if (event.cancelable && (start.held || swipe)) event.preventDefault();
    reset();
    if (swipe) back();
  }

  function context(event: MouseEvent, id: string): void {
    event.preventDefault();
    if (start) hold();
    else open(id);
  }

  onScopeDispose(reset);

  return { touchStart, touchMove, touchEnd, cancel: reset, context };
}
