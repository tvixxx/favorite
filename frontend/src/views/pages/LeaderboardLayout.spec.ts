import { flushPromises, mount, enableAutoUnmount } from "@vue/test-utils";
import { createRouter, createMemoryHistory, RouterView } from "vue-router";
import { createPinia } from "pinia";
import { useUserMoviesStore } from "@/stores/userMovies/userMoviesStore";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  LEADERBOARD_HERO_MOVIES,
  LEADERBOARD_HERO_USERS,
} from "@/router/leaderboardHeroMeta";
import LeaderboardLayout from "./LeaderboardLayout.vue";
import LeaderboardUsersPage from "./LeaderboardUsersPage.vue";
import LeaderboardMoviesPage from "./LeaderboardMoviesPage.vue";

const mocks = vi.hoisted(() => ({ fetch: vi.fn() }));

vi.mock("@/composable", () => ({
  useFetch: mocks.fetch,
  FETCH_METHOD: { get: "GET", post: "POST", delete: "DELETE" },
}));

vi.mock("@/state/state", () => ({
  useMainStore: () => ({ userData: { id: "me" }, sessionRevision: 1 }),
}));

vi.mock("@/components/Catalog/CatalogMoviePreviewModal.vue", () => ({
  default: { template: "<div />" },
}));

async function render(tab = "users") {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      {
        path: "/leaderboard",
        component: LeaderboardLayout,
        children: [
          {
            path: "users",
            component: LeaderboardUsersPage,
            meta: { leaderboardHero: LEADERBOARD_HERO_USERS },
          },
          {
            path: "movies",
            component: LeaderboardMoviesPage,
            meta: { leaderboardHero: LEADERBOARD_HERO_MOVIES },
          },
        ],
      },
      { path: "/library/:section", component: { template: "<div/>" } },
    ],
  });

  await router.push("/leaderboard/" + tab);

  const wrapper = mount(RouterView, {
    attachTo: document.body,
    global: {
      plugins: [createPinia(), router],
      stubs: { BaseIcon: true, MoviePoster: true, BaseModal: true },
    },
  });

  await flushPromises();

  return wrapper;
}

const response = (data: unknown) => ({ status: 200, data });
const user = (rank: number, userId: string) => ({
  rank,
  userId,
  displayName: "Анна Ким",
  filmsCount: 100,
  serialsCompleted: 12,
  totalScore: 112,
});

enableAutoUnmount(afterEach);

describe("Топ сообщества", () => {
  beforeEach(() => {
    mocks.fetch.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("показывает строки загрузки до получения размера и блокирует старую страницу", async () => {
    let finish!: (value: unknown) => void;

    mocks.fetch.mockImplementation((url: string) =>
      url.includes("first-page-sizes")
        ? Promise.reject(new Error("Нет подсказки"))
        : new Promise((resolve) => {
            finish = resolve;
          })
    );

    const wrapper = await render();

    expect(wrapper.findAll(".champ")).toHaveLength(3);
    finish(
      response({ total: 21, items: [user(1, "me")], myRank: 1, offset: 0 })
    );

    await flushPromises();
    await wrapper.get(".top-page .arrow:last-child").trigger("click");
    expect(wrapper.get(".results").attributes("inert")).toBeDefined();
    finish(
      response({ total: 21, items: [user(21, "next")], myRank: 1, offset: 20 })
    );

    await flushPromises();
    expect(wrapper.get(".results").attributes("inert")).toBeUndefined();
  });

  it("переходит к своей строке за пределами первой страницы и возвращает фокус", async () => {
    const scroll = vi.fn();

    vi.stubGlobal(
      "matchMedia",
      vi.fn(() => ({ matches: true }))
    );

    const prior = HTMLElement.prototype.scrollIntoView;

    HTMLElement.prototype.scrollIntoView = scroll;
    try {
      mocks.fetch.mockImplementation(async (url: string) => {
        if (url.includes("first-page-sizes"))
          return response({ users: 20, movies: 4 });

        const offset = Number(
          new URL(url, "https://demo.test").searchParams.get("offset")
        );

        return response({
          myRank: 18426,
          total: 48721,
          offset,
          items: offset ? [user(18426, "me")] : [user(1, "other")],
        });
      });

      const wrapper = await render();

      await wrapper.get("button.mine").trigger("click");
      await flushPromises();
      expect(wrapper.get(".top-page").text()).toContain("922");
      expect(wrapper.get("[data-mine]").element).toBe(document.activeElement);
      expect(scroll).toHaveBeenCalledWith(
        expect.objectContaining({ block: "center" })
      );
    } finally {
      HTMLElement.prototype.scrollIntoView = prior;
    }
  });

  it("не показывает чужую позицию, если пользователь ещё не в рейтинге", async () => {
    mocks.fetch.mockImplementation(async (url: string) =>
      url.includes("first-page-sizes")
        ? response({ users: 2, movies: 1 })
        : response({
            myRank: null,
            total: 2,
            offset: 0,
            items: [user(1, "a"), user(2, "b")],
          })
    );

    const wrapper = await render();

    expect(wrapper.findAll(".champ")).toHaveLength(2);
    expect(wrapper.find("button.mine").exists()).toBe(false);
    expect(wrapper.get(".personal a").attributes("href")).toBe(
      "/library/catalog"
    );

    expect(wrapper.find("nav.pages").exists()).toBe(false);
    expect(wrapper.find(".pages--summary").exists()).toBe(false);
  });

  it("обновляет отметку без открытой карточки после изменения коллекции", async () => {
    const row = {
      rank: 1,
      movieId: "film",
      title: "Кино",
      ratingsCount: 0,
      avgPersonalRate: null,
      inCollection: false,
    };

    mocks.fetch.mockImplementation(async (url: string, options) => {
      if (url.includes("first-page-sizes"))
        return response({ users: 1, movies: 1 });

      if (url.includes("top-movies"))
        return response({
          total: 1,
          offset: 0,
          collectionCount: 0,
          items: [row],
        });

      if (options?.method === "POST")
        return response({
          id: "link",
          userId: "me",
          movieId: row.movieId,
          movie: { id: row.movieId, title: row.title, genres: [], actors: [] },
        });

      return response({});
    });

    const wrapper = await render("movies");
    const collection = useUserMoviesStore();

    await collection.addUserMovie("me", row.movieId, {});
    await flushPromises();
    expect(wrapper.get(".personal").text()).toContain("1 из 1");
    expect(wrapper.find(".tile .saved").exists()).toBe(true);
    await collection.removeUserMovie("me", row.movieId);
    await flushPromises();
    expect(wrapper.get(".personal").text()).toContain("0 из 1");
    expect(wrapper.find(".tile .saved").exists()).toBe(false);
  });

  it("резервирует место для одного постера и не показывает ноль вместо отсутствующей оценки", async () => {
    let finish!: (response: unknown) => void;

    mocks.fetch.mockImplementation((url: string) =>
      url.includes("first-page-sizes")
        ? Promise.resolve(response({ users: 1, movies: 1 }))
        : new Promise((resolve) => {
            finish = resolve;
          })
    );

    const wrapper = await render("movies");

    expect(wrapper.findAll(".tile")).toHaveLength(1);
    expect(wrapper.get(".tile--single").attributes("disabled")).toBeDefined();
    finish(
      response({
        total: 1,
        offset: 0,
        collectionCount: 0,
        items: [
          {
            rank: 1,
            movieId: "a",
            title: "Название",
            ratingsCount: 0,
            avgPersonalRate: null,
          },
        ],
      })
    );

    await flushPromises();
    expect(wrapper.get(".tile--single").text()).toContain("Без оценок");
    expect(wrapper.find(".rating").exists()).toBe(false);
  });

  it("показывает рейтинг при недоступном размере загрузки и отличает оценку 0 от отсутствия голосов", async () => {
    mocks.fetch.mockImplementation(async (url: string) => {
      if (url.includes("first-page-sizes")) throw new Error("Сбой");

      return response({
        total: 1,
        offset: 0,
        collectionCount: 1,
        items: [
          {
            rank: 1,
            movieId: "a",
            title: "Название",
            ratingsCount: 1,
            avgPersonalRate: 0,
            inCollection: true,
          },
        ],
      });
    });

    const wrapper = await render("movies");

    expect(wrapper.get(".rating").text()).toContain("0,0");
    expect(wrapper.get(".tile").text()).toContain("В коллекции");
  });
});
