import { mount } from "@vue/test-utils";
import { nextTick, reactive } from "vue";
import { afterEach, describe, expect, it, vi } from "vitest";
import ActorsPage from "./ActorsPage.vue";

const mocks = vi.hoisted(() => ({
  layout: "DIRECTORY",
  store: {} as Record<string, unknown>,
}));

vi.mock("@/stores", () => ({ useActorsStore: () => mocks.store }));
vi.mock("@/state/state", () => ({
  useMainStore: () => ({
    userData: { id: "user-id", role: "USER", actorsLayout: mocks.layout },
  }),
}));

describe("Поиск на странице актёров", () => {
  afterEach(() => {
    vi.useRealTimers();
    mocks.layout = "DIRECTORY";
  });

  it.each([
    ["DIRECTORY", "directory", ".actors-directory"],
    ["FILMS", "films", ".cast-browser"],
  ])(
    "показывает выбранный вид %s с поиском и избранным",
    async (layout, view, selector) => {
      mocks.layout = layout;

      const person = { id: "p", name: "Без фото", moviesCount: 2 };
      const fetchActorsPage = vi.fn().mockResolvedValue(undefined);

      mocks.store = reactive({
        actorsPageCurrent: 1,
        actorsPageSize: 20,
        actorsPageTotal: 1,
        actorsSearchQ: "",
        favoritePending: new Set(),
        actorsPageItems: [person],
        filmPageItems: [
          { id: "f", title: "Фильм", actors: [person], poster: null },
        ],
        fetchActorsPage,
      });

      const wrapper = mount(ActorsPage, {
        global: {
          stubs: {
            RouterLink: true,
            BaseIcon: true,
            BaseModal: true,
            MoviePoster: true,
            ActorProfile: true,
            ActorPhotoEditor: true,
            "a-pagination": true,
          },
        },
      });

      await nextTick();
      expect(wrapper.find(selector).exists()).toBe(true);
      expect(wrapper.text()).toContain("Без фото");
      expect(fetchActorsPage).toHaveBeenCalledWith(
        expect.objectContaining({ view, favoritesOnly: false })
      );

      await wrapper
        .get('button[aria-label="Избранные актёры"]')
        .trigger("click");

      expect(fetchActorsPage).toHaveBeenLastCalledWith(
        expect.objectContaining({ view, favoritesOnly: true, page: 1 })
      );

      wrapper.unmount();
    }
  );

  it("открывает страницу с нужной буквой в общем указателе", async () => {
    const fetchActorsPage = vi.fn().mockResolvedValue(undefined);

    mocks.store = reactive({
      actorsPageCurrent: 1,
      actorsPageSize: 20,
      actorsPageTotal: 53,
      actorsSearchQ: "",
      favoritePending: new Set(),
      actorsPageItems: [{ id: "1", name: "Анна" }],
      actorsLetters: [
        { letter: "А", offset: 0 },
        { letter: "Я", offset: 40 },
      ],
      fetchActorsPage,
    });

    const wrapper = mount(ActorsPage, {
      global: {
        stubs: {
          BaseIcon: true,
          ActorProfile: true,
          ActorPhotoEditor: true,
          "a-pagination": true,
        },
      },
    });

    await nextTick();

    const letters = wrapper.findAll(".letters button");

    expect(letters.map((button) => button.text())).toEqual(["А", "Я"]);
    await letters[1].trigger("click");
    expect(fetchActorsPage).toHaveBeenLastCalledWith(
      expect.objectContaining({ page: 3, view: "directory" })
    );

    wrapper.unmount();
  });

  it("обновляет буквы и порядок после переименования, но не при закрытии редактора", async () => {
    const actor = { id: "z", name: "Zelda", createdById: "user-id" };
    const fetchActorsPage = vi.fn().mockResolvedValue(undefined);

    mocks.store = reactive({
      actorsPageCurrent: 1,
      actorsPageSize: 20,
      actorsPageTotal: 1,
      actorsSearchQ: "",
      favoritePending: new Set(),
      actorsPageItems: [actor],
      actorsLetters: [{ letter: "Z", offset: 0 }],
      fetchActorsPage,
    });

    const wrapper = mount(ActorsPage, {
      global: {
        stubs: {
          BaseIcon: true,
          ActorProfile: true,
          ActorPhotoEditor: true,
          "a-pagination": true,
        },
      },
    });
    const profile = wrapper.getComponent({ name: "ActorProfile" });

    profile.vm.$emit("edit", actor);
    await nextTick();
    wrapper
      .getComponent({ name: "ActorPhotoEditor" })
      .vm.$emit("update:modelValue", false);

    await nextTick();
    expect(fetchActorsPage).toHaveBeenCalledOnce();
    profile.vm.$emit("edit", actor);
    await nextTick();
    fetchActorsPage.mockImplementationOnce(async () => {
      mocks.store.actorsLetters = [{ letter: "Ю", offset: 0 }];
      mocks.store.actorsPageItems = [{ ...actor, name: "Юлия" }];
    });

    wrapper
      .getComponent({ name: "ActorPhotoEditor" })
      .vm.$emit("renamed", actor.id);

    await nextTick();
    expect(fetchActorsPage).toHaveBeenCalledTimes(2);
    expect(wrapper.get(".letters button").text()).toBe("Ю");
    expect(wrapper.get(".person").text()).toContain("Юлия");
    wrapper.unmount();
  });

  it("отменяет запрос после ухода со страницы", async () => {
    vi.useFakeTimers();

    const fetchActorsPage = vi.fn().mockResolvedValue(undefined);

    mocks.store = reactive({
      actorsPageCurrent: 1,
      actorsPageSize: 20,
      actorsPageTotal: 0,
      actorsSearchQ: "",
      actorsPageItems: [],
      isActorsLoading: false,
      isActorsError: null,
      fetchActorsPage,
    });

    const wrapper = mount(ActorsPage, {
      global: {
        stubs: {
          RouterLink: true,
          StateBlock: true,
          PosterGridSkeleton: true,
          "a-pagination": true,
        },
      },
    });

    mocks.store.actorsSearchQ = "Идрис";
    await nextTick();
    wrapper.unmount();
    await vi.advanceTimersByTimeAsync(350);
    expect(fetchActorsPage).toHaveBeenCalledOnce();
  });
});
