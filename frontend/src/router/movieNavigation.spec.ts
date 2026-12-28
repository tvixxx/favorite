import { beforeEach, afterEach, expect, vi, it } from "vitest";
import type { Router } from "vue-router";
import { loadMovieDetail, openMovieDetail } from "./movieNavigation";

vi.mock("@/views/pages/MovieDetail.vue", () => ({
  default: { name: "MovieDetail" },
}));

function setup(reduced = false) {
  const started = vi.fn((update: () => Promise<void>) => ({
    finished: update(),
  }));

  vi.stubGlobal("matchMedia", () => ({ matches: reduced }));
  Object.defineProperty(document, "startViewTransition", {
    value: started,
    configurable: true,
  });

  document.body.innerHTML =
    '<article data-movie-id="film" class="movie-card"><span class="movie-card__poster"></span></article>';

  const push = vi.fn(async () => {
    document.body.innerHTML = '<div class="detail-hero__bg"></div>';
  });

  return {
    started,
    push,
    router: {
      push,
      currentRoute: { value: { params: { id: "film" } } },
    } as unknown as Router,
  };
}

beforeEach(async () => {
  await loadMovieDetail();
});

afterEach(() => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(document, "startViewTransition");
  document.body.innerHTML = "";
});

it("после перехода к известной карточке не оставляет служебных атрибутов", async () => {
  const { started, push, router } = setup();

  await openMovieDetail(router, "film", true);
  expect(started).toHaveBeenCalledOnce();
  expect(push).toHaveBeenCalledExactlyOnceWith("/detail/film");
  expect(
    document.querySelector("[data-moving-poster],[data-movie-transition]")
  ).toBeNull();
});

it.each([
  [true, true],
  [false, false],
])(
  "без данных или при уменьшенном движении открывает страницу без анимации",
  async (reduced, cached) => {
    const { started, push, router } = setup(reduced);

    await openMovieDetail(router, "film", cached);
    expect(started).not.toHaveBeenCalled();
    expect(push).toHaveBeenCalledExactlyOnceWith("/detail/film");
  }
);

it("при недоступности перехода не теряет навигацию", async () => {
  const { started, push, router } = setup();

  started.mockImplementation(() => {
    throw new Error("unavailable");
  });

  await openMovieDetail(router, "film", true);
  expect(push).toHaveBeenCalledExactlyOnceWith("/detail/film");
  expect(
    document.querySelector("[data-moving-poster],[data-movie-transition]")
  ).toBeNull();
});
