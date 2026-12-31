import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import { nextTick } from "vue";
import CinemaStage from "./CinemaStage.vue";

const key = (value: string, target: EventTarget = window): void => {
  target.dispatchEvent(
    new KeyboardEvent("keydown", { key: value, bubbles: true })
  );
};

function render() {
  const view = mount(CinemaStage, {
    props: {
      modelValue: false,
      "onUpdate:modelValue": (next: boolean) => {
        void view.setProps({ modelValue: next });
      },
    },
  });

  return view;
}

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

describe("Режим кинозала", () => {
  it("переключается с клавиатуры только вне поля ввода и модального окна", async () => {
    const view = render();

    try {
      const field = document.createElement("input");

      document.body.append(field);
      key("k", field);
      await nextTick();
      expect(view.emitted("update:modelValue")).toBeUndefined();
      key("л");
      await nextTick();
      expect(document.documentElement.classList.contains("fv-cinema")).toBe(
        true
      );

      const overlay = document.createElement("div");

      overlay.setAttribute("aria-modal", "true");
      document.body.append(overlay);
      key("Escape");
      await nextTick();
      expect(document.documentElement.classList.contains("fv-cinema")).toBe(
        true
      );

      overlay.remove();
      key("Escape");
      await nextTick();
      expect(document.documentElement.classList.contains("fv-cinema")).toBe(
        false
      );
    } finally {
      view.unmount();
    }
  });

  it("при выходе убирает фон и обработчик клавиш, не меняет цветовую тему", async () => {
    const view = render();
    const theme = document.documentElement.dataset.theme;

    await view.setProps({ modelValue: true });
    expect(document.documentElement.classList.contains("fv-cinema")).toBe(true);
    view.unmount();
    key("k");
    await nextTick();
    expect(view.emitted("update:modelValue")).toBeUndefined();
    expect(document.documentElement.classList.contains("fv-cinema")).toBe(
      false
    );

    expect(document.documentElement.dataset.theme).toBe(theme);
  });
});
