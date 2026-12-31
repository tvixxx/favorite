import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import CollectionFiltersBar from "./CollectionFiltersBar.vue";
import { WatchStatus } from "@/stores";

describe("Поиск в коллекции", () => {
  afterEach(() => vi.useRealTimers());

  it("сохраняет три счётчика статусов при загрузке и ошибке без фиктивных нулей", async () => {
    const view = mount(CollectionFiltersBar, {
      props: { searchHandler: vi.fn(), stats: null },
      global: {
        stubs: { BaseIcon: true, FiltersSheet: true, FiltersActiveTags: true },
      },
    });

    try {
      const counters = () =>
        view.findAll(".collection-filters__status .section-count").slice(1);

      expect(counters()).toHaveLength(3);
      expect(
        counters().every((c) => c.attributes("aria-hidden") === "true")
      ).toBe(true);

      expect(counters().map((c) => c.text())).toEqual(["—", "—", "—"]);
      await view.setProps({
        stats: {
          totalMovies: 48,
          totalCompleted: 32,
          totalWatching: 4,
          totalSeeLater: 12,
        },
      });

      expect(counters().map((c) => c.text())).toEqual(["4", "12", "32"]);
      expect(counters().every((c) => !c.attributes("aria-hidden"))).toBe(true);
      await view.setProps({ stats: null });
      expect(counters().map((c) => c.text())).toEqual(["—", "—", "—"]);
      await view.setProps({
        stats: {
          totalMovies: 0,
          totalCompleted: 0,
          totalWatching: 0,
          totalSeeLater: 0,
        },
      });

      expect(counters().map((c) => c.text())).toEqual(["0", "0", "0"]);
    } finally {
      view.unmount();
    }
  });

  it("показывает и снимает формат, пришедший из профиля", async () => {
    const wrapper = mount(CollectionFiltersBar, {
      props: {
        searchHandler: vi.fn(),
        filters: { isSerial: true, watchStatus: WatchStatus.WATCHING },
      },
      global: { stubs: { BaseIcon: true, FiltersSheet: true } },
    });

    try {
      expect(wrapper.get(".collection-filters__badge").text()).toBe("1");
      await wrapper
        .get('[aria-label="Убрать фильтр: Сериалы и выпуски"]')
        .trigger("click");

      expect(wrapper.emitted("update:filters")).toEqual([
        [{ isSerial: undefined, watchStatus: WatchStatus.WATCHING }],
      ]);
    } finally {
      wrapper.unmount();
    }
  });

  it("не запускает отложенный поиск после закрытия страницы", async () => {
    vi.useFakeTimers();

    const searchHandler = vi.fn().mockResolvedValue(undefined);
    const wrapper = mount(CollectionFiltersBar, {
      props: { searchHandler },
      global: {
        stubs: {
          BaseIcon: true,
          FiltersSheet: true,
          FiltersActiveTags: true,
        },
      },
    });

    await wrapper.get("input").setValue("Светлячок");
    wrapper.unmount();
    await vi.advanceTimersByTimeAsync(350);
    expect(searchHandler).not.toHaveBeenCalled();
  });

  it("синхронизирует статус и поиск после внешнего сброса", async () => {
    const wrapper = mount(CollectionFiltersBar, {
      props: {
        searchHandler: vi.fn(),
        filters: { watchStatus: WatchStatus.COMPLETED },
        searchQuery: "Светлячок",
      },
      global: {
        stubs: { BaseIcon: true, FiltersSheet: true, FiltersActiveTags: true },
      },
    });

    expect(wrapper.get("input").element.value).toBe("Светлячок");
    expect(
      wrapper
        .findAll("button")
        .find((button) => button.text() === "Просмотрено")
        ?.attributes("aria-pressed")
    ).toBe("true");

    await wrapper.setProps({ filters: {}, searchQuery: "" });
    expect(wrapper.get("input").element.value).toBe("");
    expect(
      wrapper
        .findAll("button")
        .find((button) => button.text() === "Все")
        ?.attributes("aria-pressed")
    ).toBe("true");

    expect(wrapper.emitted("update:filters")).toBeUndefined();
    wrapper.unmount();
  });

  it("ищет последнюю строку через 220 мс, а Enter не дублирует отложенный запрос", async () => {
    vi.useFakeTimers();

    const searchHandler = vi.fn().mockResolvedValue(undefined);
    const wrapper = mount(CollectionFiltersBar, {
      props: { searchHandler },
      global: {
        stubs: { BaseIcon: true, FiltersSheet: true, FiltersActiveTags: true },
      },
    });

    await wrapper.get("input").setValue("Свет");
    await vi.advanceTimersByTimeAsync(200);
    await wrapper.get("input").setValue("  Светлячок  ");
    await vi.advanceTimersByTimeAsync(219);
    expect(searchHandler).not.toHaveBeenCalled();
    await wrapper.get("input").trigger("keydown.enter");
    await vi.advanceTimersByTimeAsync(350);
    expect(searchHandler).toHaveBeenCalledExactlyOnceWith("Светлячок");
    await wrapper.get("input").setValue("Дюна");
    await vi.advanceTimersByTimeAsync(220);
    expect(searchHandler).toHaveBeenLastCalledWith("Дюна");
    wrapper.unmount();
  });

  it("внешний сброс отменяет запрос набранной строки", async () => {
    vi.useFakeTimers();

    const searchHandler = vi.fn().mockResolvedValue(undefined);
    const wrapper = mount(CollectionFiltersBar, {
      props: { searchHandler, searchQuery: "Старый" },
      global: {
        stubs: { BaseIcon: true, FiltersSheet: true, FiltersActiveTags: true },
      },
    });

    await wrapper.get("input").setValue("Новый");
    await wrapper.setProps({ searchQuery: "" });
    await vi.advanceTimersByTimeAsync(350);
    expect(wrapper.get("input").element.value).toBe("");
    expect(searchHandler).not.toHaveBeenCalled();
    wrapper.unmount();
  });
});
