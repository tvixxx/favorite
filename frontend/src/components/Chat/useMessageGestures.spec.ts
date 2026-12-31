import { effectScope } from "vue";
import { describe, expect, it, vi, afterEach } from "vitest";
import { useMessageGestures } from "./useMessageGestures";

function start() {
  vi.useFakeTimers();

  const scope = effectScope();
  const open = vi.fn();
  const back = vi.fn();
  const gestures = scope.run(() => useMessageGestures(open, back))!;
  const row = document.createElement("article");

  row.dataset.chatMessage = "chosen";

  const target = document.createElement("span");

  row.append(target);
  function touch(x: number, y: number, at = 0): TouchEvent {
    const point = { clientX: x, clientY: y };

    return {
      target,
      timeStamp: at,
      touches: [point],
      changedTouches: [point],
      cancelable: true,
      preventDefault: vi.fn(),
    } as unknown as TouchEvent;
  }

  gestures.touchStart(touch(10, 10));

  return { gestures, open, back, touch, scope };
}

describe("Управление сообщением касанием", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("открывает меню один раз и поглощает нажатие при отпускании", () => {
    const { gestures, open, touch, scope } = start();

    vi.advanceTimersByTime(600);
    gestures.context(new MouseEvent("contextmenu"), "chosen");

    const release = touch(10, 10, 700);

    gestures.touchEnd(release);
    expect(open).toHaveBeenCalledTimes(1);
    expect(open).toHaveBeenCalledWith("chosen");
    expect(release.preventDefault).toHaveBeenCalled();
    scope.stop();
  });

  it("не открывает меню при прокрутке", () => {
    const { gestures, open, back, touch, scope } = start();

    gestures.touchMove(touch(15, 102, 100));
    vi.advanceTimersByTime(550);

    const release = touch(15, 110, 600);

    gestures.touchEnd(release);
    expect(open).not.toHaveBeenCalled();
    expect(back).not.toHaveBeenCalled();
    expect(release.preventDefault).not.toHaveBeenCalled();
    scope.stop();
  });

  it("возвращается к списку только после горизонтального свайпа", () => {
    const { gestures, open, back, touch, scope } = start();

    gestures.touchEnd(touch(140, 12, 175));
    expect(back).toHaveBeenCalledTimes(1);
    expect(open).not.toHaveBeenCalled();
    scope.stop();
  });

  it("при переходе в другую переписку отменяет отложенное открытие", () => {
    const { open, scope } = start();

    scope.stop();
    vi.advanceTimersByTime(1000);
    expect(open).not.toHaveBeenCalled();
  });
});
