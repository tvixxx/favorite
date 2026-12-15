import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import MovieCard from "./MovieCard.vue";

describe("Доступность карточки фильма", () => {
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
