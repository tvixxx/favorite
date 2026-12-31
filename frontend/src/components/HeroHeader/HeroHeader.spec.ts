import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import HeroHeader from "./HeroHeader.vue";

describe("Шапки разделов", () => {
  it.each(["collection", "catalog", "actors", "lists", "favorites"] as const)(
    "предлагает выбор кадра в разделе %s",
    (section) => {
      const view = mount(HeroHeader, {
        global: { stubs: { BaseModal: true } },
        props: { section, title: "Раздел" },
      });

      expect(view.get('[aria-label="Сменить кадр"]').isVisible()).toBe(true);
      view.unmount();
    }
  );

  it.each(["diary", "friends", "chat", "top"] as const)(
    "оставляет компактную шапку без кадра в разделе %s",
    (section) => {
      const view = mount(HeroHeader, {
        global: { stubs: { BaseModal: true } },
        props: { section, title: "Раздел", count: 0 },
      });

      expect(view.get("h1").text()).toBe("Раздел");
      expect(view.find('[aria-label="Сменить кадр"]').exists()).toBe(false);
      expect(view.text()).toContain("0");
      view.unmount();
    }
  );

  it("различает ещё неизвестное количество и ноль, сохраняет полное значение", async () => {
    const title = "Фильмы: " + "Я".repeat(220);
    const view = mount(HeroHeader, {
      global: { stubs: { BaseModal: true } },
      props: { section: "catalog", title },
    });

    expect(view.get("h1").attributes("title")).toBe(title);
    expect(view.text()).not.toContain("0");
    await view.setProps({ count: 9876543210 });
    expect(view.text().replace(/\s/g, "")).toContain("9876543210");
    await view.setProps({ count: 0 });
    expect(view.text()).toContain("0");
    view.unmount();
  });

  it("смена кадра не меняет фон соседнего раздела", async () => {
    const view = mount(HeroHeader, {
      props: { section: "actors", title: "Актёры" },
      global: {
        stubs: {
          BaseModal: {
            props: ["modelValue"],
            template: '<div v-if="modelValue"><slot name="body"/></div>',
          },
        },
      },
    });
    const background = () =>
      view.get(".hero-header__scene").attributes("class");
    const start = background();

    await view.get('[aria-label="Сменить кадр"]').trigger("click");
    await view.get('[aria-label="Озеро"]').trigger("click");
    expect(background()).not.toEqual(start);
    expect(view.find('[aria-label="Озеро"]').exists()).toBe(false);
    await view.setProps({ section: "lists" });
    expect(background()).toEqual(start);
    view.unmount();
  });
});
