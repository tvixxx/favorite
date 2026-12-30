import { mount } from "@vue/test-utils";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import Modal from "./BaseModal.vue";
import FiltersSheet from "@/components/MoviesFiltersPanel/FiltersSheet.vue";
import { useEscapeKey } from "@/composable/useEscapeKey";
import { defineComponent, nextTick, ref } from "vue";

describe("BaseModal", () => {
  let wrapper: ReturnType<typeof mount>;

  beforeEach(() => {
    document.body.innerHTML = "";
  });

  afterEach(() => {
    wrapper?.unmount();
    vi.unstubAllGlobals();
  });

  it("отделяет обложку списка от области с прокруткой и сохраняет имя диалога", () => {
    wrapper = mount(Modal, {
      props: {
        modelValue: true,
        headerless: true,
        ariaLabel: "Сериалы про агентов",
      },
      slots: {
        cover: "<header>Сериалы про агентов</header>",
        body: "<article>Светлячок</article>",
      },
      global: { stubs: { BaseIcon: true, "a-button": true } },
    });

    const dialog = document.querySelector('[role="dialog"]')!;
    const scroll = dialog.querySelector("[data-sheet-scroll]")!;

    expect(dialog.getAttribute("aria-label")).toBe("Сериалы про агентов");
    expect(dialog.querySelector("header")?.textContent).toBe(
      "Сериалы про агентов"
    );

    expect(scroll.querySelector("header")).toBeNull();
    expect(scroll.textContent).toContain("Светлячок");
  });

  it("оставляет закрытие диалога, когда действие применяется без футера", () => {
    wrapper = mount(Modal, {
      props: { modelValue: true, hideFooter: true },
      global: { stubs: { BaseIcon: true, "a-button": true } },
    });

    const dialog = document.querySelector('[role="dialog"]');

    expect(dialog?.querySelector(".modal__footer")).toBeNull();
    expect(dialog?.querySelector('[aria-label="Закрыть"]')).not.toBeNull();
  });

  it("сохраняет модалку в видимой области при появлении экранной клавиатуры", async () => {
    const viewport = Object.assign(new EventTarget(), {
      height: 800,
      offsetTop: 0,
      scale: 1,
    });

    vi.stubGlobal("visualViewport", viewport);
    wrapper = mount(Modal, {
      props: { modelValue: true },
      global: { stubs: { BaseIcon: true, "a-button": true, Teleport: false } },
    });

    await nextTick();

    const backdrop = document.querySelector<HTMLElement>(".modal-backdrop")!;

    expect(backdrop.style.height).toBe("800px");
    viewport.height = 360;
    viewport.offsetTop = 20;
    viewport.dispatchEvent(new Event("resize"));
    await nextTick();
    expect(backdrop.style.height).toBe("360px");
    expect(backdrop.style.top).toBe("20px");
    viewport.scale = 2;
    viewport.dispatchEvent(new Event("resize"));
    await nextTick();
    expect(backdrop.style.height).toBe("");
  });

  it("при размонтировании открытого окна возвращает фокус на кнопку", async () => {
    const opener = document.createElement("button");

    document.body.append(opener);
    opener.focus();
    wrapper = mount(Modal, {
      props: { modelValue: true },
      global: { stubs: { BaseIcon: true, "a-button": true } },
    });

    await nextTick();
    expect(document.activeElement?.getAttribute("role")).toBe("dialog");
    wrapper.unmount();
    expect(document.activeElement).toBe(opener);
  });

  it("по Shift+Tab с контейнера переходит на последнюю кнопку окна", async () => {
    wrapper = mount(Modal, {
      props: { modelValue: true },
      slots: { footer: "<button id='last-action'>Готово</button>" },
      global: { stubs: { BaseIcon: true, "a-button": true } },
    });

    await nextTick();

    const last = document.querySelector<HTMLElement>("#last-action")!;

    Object.defineProperty(last, "offsetParent", { value: document.body });
    window.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Tab", shiftKey: true })
    );

    expect(document.activeElement).toBe(last);
  });

  it("закрытие при клике на фон", async () => {
    wrapper = mount(Modal, {
      props: { modelValue: true },
      global: {
        stubs: {
          Transition: false,
          Teleport: false,
          BaseIcon: true,
          "a-button": true,
        },
      },
    });

    const backdrop = document.querySelector(".modal-backdrop");

    expect(backdrop).toBeTruthy();

    await (backdrop as Element).dispatchEvent(
      new MouseEvent("click", { bubbles: true })
    );

    await nextTick();

    expect(wrapper.emitted("update:modelValue")).toEqual([[false]]);
  });

  describe("две открытые модалки", () => {
    const createModal = () =>
      mount(Modal, {
        props: { modelValue: false },
        global: { stubs: { BaseIcon: true, "a-button": true } },
      });

    const pressEscape = async () => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));

      await nextTick();
    };

    it("Esc закрывает только верхнюю", async () => {
      const bottom = createModal();
      const top = createModal();

      await bottom.setProps({ modelValue: true });
      await top.setProps({ modelValue: true });
      await pressEscape();

      expect(top.emitted("update:modelValue")).toEqual([[false]]);
      expect(bottom.emitted("update:modelValue")).toBeUndefined();

      bottom.unmount();
      top.unmount();
    });

    it("после закрытия верхней Esc доходит до нижней", async () => {
      const bottom = createModal();
      const top = createModal();

      await bottom.setProps({ modelValue: true });
      await top.setProps({ modelValue: true });
      await top.setProps({ modelValue: false });
      await pressEscape();

      expect(bottom.emitted("update:modelValue")).toEqual([[false]]);

      bottom.unmount();
      top.unmount();
    });
  });

  it("Esc закрывает только модалку поверх панели фильтров", async () => {
    const filters = mount(FiltersSheet, {
      props: { modelValue: false, activeCount: 0 },
      global: { stubs: { BaseIcon: true } },
    });

    wrapper = mount(Modal, {
      props: { modelValue: false },
      global: { stubs: { BaseIcon: true, "a-button": true } },
    });

    try {
      await filters.setProps({ modelValue: true });
      await wrapper.setProps({ modelValue: true });
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
      await nextTick();
      expect(wrapper.emitted("update:modelValue")).toEqual([[false]]);
      expect(filters.emitted("update:modelValue")).toBeUndefined();
    } finally {
      filters.unmount();
    }
  });

  it("закрывает по Esc модалку, смонтированную открытой", async () => {
    wrapper = mount(Modal, {
      props: { modelValue: true },
      global: { stubs: { BaseIcon: true, "a-button": true } },
    });

    await nextTick();
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    await nextTick();
    expect(wrapper.emitted("update:modelValue")).toEqual([[false]]);
  });

  it("Esc под панелью фильтров не отменяет действие на странице", async () => {
    const isActive = ref(false);
    const cancel = vi.fn();

    wrapper = mount(
      defineComponent({
        setup() {
          useEscapeKey(isActive, cancel);

          return () => null;
        },
      })
    );

    isActive.value = true;
    await nextTick();

    const filters = mount(FiltersSheet, {
      props: { modelValue: true, activeCount: 0 },
      global: { stubs: { BaseIcon: true } },
    });

    try {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
      expect(filters.emitted("update:modelValue")).toEqual([[false]]);
      expect(cancel).not.toHaveBeenCalled();

      await filters.setProps({ modelValue: false });
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
      expect(cancel).toHaveBeenCalledOnce();
    } finally {
      filters.unmount();
    }
  });
});
