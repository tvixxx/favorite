import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import MovieCard from "./MovieCard.vue";

describe("Доступность карточки фильма", () => {
  it("запрашивает первую миниатюру сразу и при ошибке пробует оригинал до заглушки", async () => {
    const original =
      "https://artworks.thetvdb.com/banners/v4/movie/1620/posters/69d28320631a6.jpg";
    const wrapper = mount(MovieCard, {
      props: { title: "Механик", posterSrc: original, priority: true },
      global: { stubs: { BaseIcon: true } },
    });
    const img = wrapper.get("img");

    expect(img.attributes("src")).toBe(original.replace(".jpg", "_t.jpg"));
    expect(img.attributes("loading")).toBe("eager");
    expect(img.attributes("fetchpriority")).toBe("high");
    await img.trigger("error");
    expect(wrapper.get("img").attributes("src")).toBe(original);
    expect(wrapper.emitted("poster-error")).toBeUndefined();
    await wrapper.get("img").trigger("error");
    expect(wrapper.get("img").attributes("src")).toMatch(/^data:image/);
    expect(wrapper.emitted("poster-error")).toHaveLength(1);
    await wrapper.setProps({ priority: false, posterSrc: original + "?v=2" });
    expect(wrapper.get("img").attributes("src")).toBe(original + "?v=2");
    expect(wrapper.get("img").attributes("loading")).toBe("lazy");
    wrapper.unmount();
  });

  it("показывает статус вместо повторного добавления фильма из коллекции", async () => {
    const wrapper = mount(MovieCard, {
      props: {
        title: "Светлячок",
        posterSrc: "/poster.jpg",
        addable: true,
        inCollection: true,
      },
      global: { stubs: { BaseIcon: true } },
    });

    expect(wrapper.text()).toContain("У меня");
    expect(wrapper.find('[aria-label="Добавить в коллекцию"]').exists()).toBe(
      false
    );

    await wrapper.get("article").trigger("click");
    expect(wrapper.emitted("open")).toHaveLength(1);
    await wrapper.setProps({ inCollection: false });
    expect(wrapper.find('[aria-label="Добавить в коллекцию"]').exists()).toBe(
      true
    );

    wrapper.unmount();
  });

  it("открывает фильм клавишами Enter и пробелом", async () => {
    const wrapper = mount(MovieCard, {
      props: { title: "Светлячок", posterSrc: "/poster.jpg" },
      global: { stubs: { BaseIcon: true } },
    });

    expect(wrapper.get("article").attributes("tabindex")).toBe("0");
    await wrapper.get("article").trigger("keydown", { key: "Enter" });
    await wrapper.get("article").trigger("keydown", { key: " " });
    expect(wrapper.emitted("open")).toHaveLength(2);
  });

  it("действие избранного не открывает фильм и имеет корректную метку", async () => {
    const wrapper = mount(MovieCard, {
      props: { title: "Светлячок", posterSrc: "/poster.jpg", favorite: true },
      global: { stubs: { BaseIcon: true } },
    });

    expect(wrapper.get("button").attributes("aria-label")).toBe(
      "Убрать из избранного"
    );

    await wrapper.get("button").trigger("keydown", { key: "Enter" });
    await wrapper.get("button").trigger("click");
    expect(wrapper.emitted("toggle-favorite")).toHaveLength(1);
    expect(wrapper.emitted("open")).toBeUndefined();
  });
});
