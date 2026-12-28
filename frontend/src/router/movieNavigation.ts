import { nextTick } from "vue";
import type { Router } from "vue-router";

let loaded = false;

export async function loadMovieDetail() {
  const page = await import("@/views/pages/MovieDetail.vue");

  loaded = true;

  return page.default;
}

// Не держим снимок текущей страницы на время загрузки модуля или данных.
export async function openMovieDetail(
  router: Router,
  id: string,
  cached: boolean
): Promise<void> {
  const navigate = () => router.push("/detail/" + id);
  const root = document.documentElement;

  if (
    !cached ||
    !loaded ||
    !document.startViewTransition ||
    !window.matchMedia ||
    window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
    root.hasAttribute("data-movie-transition")
  ) {
    await navigate();

    return;
  }

  const source = Array.from(
    document.querySelectorAll<HTMLElement>(".movie-card[data-movie-id]")
  )
    .find((card) => card.dataset.movieId === id)
    ?.querySelector(".movie-card__poster");

  if (!source) {
    await navigate();

    return;
  }

  root.setAttribute("data-movie-transition", "");
  source.setAttribute("data-moving-poster", "");

  let started = false;

  try {
    const transition = document.startViewTransition(async () => {
      started = true;

      const failure = await navigate();

      if (failure || router.currentRoute.value.params.id !== id) return;
      await nextTick();

      const target = document.querySelector(
        ".detail-hero__bg, .detail-panel__poster-img"
      );

      target?.setAttribute("data-moving-poster", "");
    });

    await transition.finished;
  } catch (error) {
    if (!started) await navigate();
    else throw error;
  } finally {
    root.removeAttribute("data-movie-transition");
    source.removeAttribute("data-moving-poster");
    document
      .querySelector("[data-moving-poster]")
      ?.removeAttribute("data-moving-poster");
  }
}
