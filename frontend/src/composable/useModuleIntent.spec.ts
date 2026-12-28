import { afterEach, describe, expect, it, vi } from "vitest";
import { defineComponent } from "vue";
import { mount } from "@vue/test-utils";
import { useModuleIntent } from "./useModuleIntent";

describe("Подготовка модуля при намерении открыть экран", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  function setup() {
    const load = vi.fn().mockResolvedValue({});
    const wrapper = mount(
      defineComponent({
        setup() {
          return useModuleIntent(load);
        },
        template:
          '<button @focus="prepare" @pointerenter="hover" @pointerleave="cancel"/>',
      })
    );

    return { wrapper, load };
  }

  it("отменяет мимолётное наведение, ждёт 120 мс и не запрашивает модуль дважды", async () => {
    vi.useFakeTimers();

    const { wrapper, load } = setup();

    await wrapper.trigger("pointerenter", { pointerType: "mouse" });
    await vi.advanceTimersByTimeAsync(119);
    expect(load).not.toHaveBeenCalled();
    await wrapper.trigger("pointerleave");
    await vi.advanceTimersByTimeAsync(120);
    expect(load).not.toHaveBeenCalled();
    await wrapper.trigger("pointerenter", { pointerType: "mouse" });
    await vi.advanceTimersByTimeAsync(120);
    expect(load).toHaveBeenCalledOnce();
    await wrapper.trigger("focus");
    expect(load).toHaveBeenCalledOnce();
    wrapper.unmount();
  });

  it("учитывает экономию трафика, офлайн и фокус с клавиатуры", async () => {
    const network = { onLine: true, connection: { saveData: true } };

    vi.stubGlobal("navigator", network);

    const { wrapper, load } = setup();

    await wrapper.trigger("focus");
    network.connection.saveData = false;
    network.onLine = false;
    await wrapper.trigger("focus");
    expect(load).not.toHaveBeenCalled();
    network.onLine = true;
    await wrapper.trigger("focus");
    expect(load).toHaveBeenCalledOnce();
    wrapper.unmount();
  });

  it("не запускает отложенную загрузку после ухода со страницы", async () => {
    vi.useFakeTimers();

    const { wrapper, load } = setup();

    await wrapper.trigger("pointerenter", { pointerType: "mouse" });
    wrapper.unmount();
    await vi.advanceTimersByTimeAsync(130);
    expect(load).not.toHaveBeenCalled();
  });
});
