import { nextTick } from "vue";
import type { Router } from "vue-router";

type Session = { sessionRevision: number; userData?: { id: string } | null };
interface GridOrigin {
  path: string;
  label: string;
  id: string;
  owner: string;
  revision: number;
  top: number;
  count: number;
}

const origins = new WeakMap<Router, GridOrigin>();

export function originFor(
  router: Router,
  session: Session
): GridOrigin | undefined {
  const point = origins.get(router);

  return point &&
    point.revision === session.sessionRevision &&
    point.owner === session.userData?.id
    ? point
    : undefined;
}

function card(id: string) {
  return Array.from(
    document.querySelectorAll<HTMLElement>(".movie-card[data-movie-id]")
  ).find((el) => el.dataset.movieId === id);
}

// Фильтры и загруженные страницы остаются в Pinia только до выхода из цепочки карточек.
export function trackGrid(
  router: Router,
  session: Session,
  reset: () => void,
  count: () => number
) {
  const previous = originFor(router, session);
  const restore =
    previous?.path === router.currentRoute?.value.fullPath
      ? previous
      : undefined;

  origins.delete(router);

  let restored = false;
  const pending = restore ? new AbortController() : null;

  if (pending) {
    for (const event of ["pointerdown", "wheel", "keydown", "touchstart"]) {
      window.addEventListener(event, () => pending.abort(), {
        signal: pending.signal,
        passive: true,
        once: true,
      });
    }
  }

  let away = false;
  let disposed = false;
  const stop = router.afterEach?.((to, from, failure) => {
    if (failure) return;
    if (away) {
      if (to.name === "detail") return;
      stop();

      const origin = originFor(router, session);

      if (!origin || origin.path !== to.fullPath) {
        origins.delete(router);
        if (origin) reset();
      }

      return;
    }

    if (to.name !== "detail" || !session.userData?.id) return;

    const label =
      from.name === "favorites"
        ? "Избранное"
        : from.name === "library-catalog"
        ? "Каталог"
        : from.name === "library-actor"
        ? "Актёры"
        : "Моя коллекция";
    const id = String(to.params.id);
    const index = Array.from(
      document.querySelectorAll<HTMLElement>(".movie-card[data-movie-id]")
    ).findIndex((el) => el.dataset.movieId === id);
    const locked =
      document.body.style.position === "fixed"
        ? -parseFloat(document.body.style.top)
        : 0;

    origins.set(router, {
      path: from.fullPath,
      label,
      id,
      owner: session.userData.id,
      revision: session.sessionRevision,
      top: locked || window.scrollY,
      count: index >= 0 ? index + 1 : count(),
    });

    away = true;
  });

  return {
    returning: !!restore,
    leave() {
      disposed = true;
      pending?.abort();
      if (!away) {
        stop?.();
        reset();
      }
    },
    async restore(loadMore: () => Promise<void>) {
      if (!restore || restored) return;
      restored = true;

      const active = () =>
        !disposed &&
        !pending?.signal.aborted &&
        router.currentRoute.value.fullPath === restore.path &&
        restore.owner === session.userData?.id &&
        restore.revision === session.sessionRevision;

      while (active() && count() > 0 && count() < restore.count) {
        const size = count();

        await loadMore();
        if (count() <= size) break;
      }

      await nextTick();
      if (!active()) return;
      requestAnimationFrame(() => {
        if (!active()) return;
        pending?.abort();
        window.scrollTo({ top: restore.top, behavior: "instant" });

        const el = card(restore.id);

        el?.focus({ preventScroll: true });
        if (el) {
          const rect = el.getBoundingClientRect();

          if (rect.top < 0 || rect.bottom > window.innerHeight)
            el.scrollIntoView({ block: "center" });
        }
      });
    },
  };
}
