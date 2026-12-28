import {
  createRouter,
  createWebHistory,
  type RouteRecordRaw,
} from "vue-router";
import { loadMovieDetail } from "./movieNavigation";
import { useMainStore } from "@/state/state";
import { fetchFeedbackAvailability } from "@/composable/useFeedbackAvailability";
import {
  LEADERBOARD_HERO_MOVIES,
  LEADERBOARD_HERO_USERS,
} from "@/router/leaderboardHeroMeta";
import {
  LIBRARY_HERO_ACTORS,
  LIBRARY_HERO_CATALOG,
  LIBRARY_HERO_COLLECTION,
  LIBRARY_HERO_LISTS,
  LIBRARY_HERO_DIARY,
} from "@/router/libraryHeroMeta";

const routes: Array<RouteRecordRaw> = [
  {
    path: "/admin",
    name: "admin",
    component: () => import("@/views/pages/AdminPage.vue"),
    meta: { requiresAuth: true, requiresAdmin: true },
  },
  {
    path: "/",
    redirect: "/library/collection",
  },
  {
    path: "/login",
    name: "login",
    component: () => import("@/views/pages/LoginUser.vue"),
    meta: {
      guest: true,
    },
  },
  {
    path: "/reset-password",
    name: "reset-password",
    component: () => import("@/views/pages/LoginUser.vue"),
    props: { reset: true },
    meta: { authScreen: true, hideMobileTabBar: true },
  },
  {
    path: "/create",
    name: "create",
    component: () => import("@/views/pages/CreateMovie.vue"),
    meta: {
      requiresAuth: true,
      // Форма во весь экран со своей закреплённой кнопкой (эталон)
      hideMobileTabBar: true,
    },
  },
  {
    path: "/my-collection",
    redirect: { name: "library-collection" },
  },
  {
    path: "/list",
    redirect: "/library/collection",
  },
  {
    path: "/catalog",
    redirect: { name: "library-catalog" },
  },
  {
    path: "/library",
    name: "library",
    component: () => import("@/views/pages/LibraryLayout.vue"),
    meta: {
      requiresAuth: true,
    },
    redirect: "/library/collection",
    children: [
      {
        path: "collection",
        name: "library-collection",
        component: () => import("@/views/pages/MovieList.vue"),
        meta: {
          libraryHero: LIBRARY_HERO_COLLECTION,
        },
      },
      {
        path: "catalog",
        name: "library-catalog",
        component: () => import("@/views/pages/CatalogPage.vue"),
        meta: {
          libraryHero: LIBRARY_HERO_CATALOG,
        },
      },
      {
        path: "actors",
        name: "library-actors",
        component: () => import("@/views/pages/ActorsPage.vue"),
        meta: {
          libraryHero: LIBRARY_HERO_ACTORS,
        },
      },
      {
        path: "actors/:actorId",
        name: "library-actor",
        component: () => import("@/views/pages/CatalogPage.vue"),
        props: true,
      },
      {
        path: "lists",
        name: "library-lists",
        component: () => import("@/views/pages/MyListsPage.vue"),
        meta: {
          libraryHero: LIBRARY_HERO_LISTS,
        },
      },
      {
        path: "diary",
        name: "library-diary",
        component: () => import("@/views/pages/WatchDiaryPage.vue"),
        meta: { libraryHero: LIBRARY_HERO_DIARY },
      },
    ],
  },
  {
    path: "/detail/:id",
    name: "detail",
    component: loadMovieDetail,
    meta: {
      requiresAuth: true,
      // На детальной низ занимает своя панель действий (эталон) — таб-бар прячем
      hideMobileTabBar: true,
    },
  },
  {
    path: "/favorites",
    name: "favorites",
    component: () => import("@/views/pages/FavoritesPage.vue"),
    meta: {
      requiresAuth: true,
    },
  },
  {
    path: "/leaderboard",
    name: "leaderboard",
    component: () => import("@/views/pages/LeaderboardLayout.vue"),
    meta: {
      requiresAuth: true,
    },
    redirect: { name: "leaderboard-users" },
    children: [
      {
        path: "users",
        name: "leaderboard-users",
        component: () => import("@/views/pages/LeaderboardUsersPage.vue"),
        meta: {
          leaderboardHero: LEADERBOARD_HERO_USERS,
        },
      },
      {
        path: "movies",
        name: "leaderboard-movies",
        component: () => import("@/views/pages/LeaderboardMoviesPage.vue"),
        meta: {
          leaderboardHero: LEADERBOARD_HERO_MOVIES,
        },
      },
    ],
  },
  {
    path: "/notifications",
    name: "notifications",
    component: () =>
      import("@/components/Notifications/NotificationCenter.vue"),
    meta: { requiresAuth: true },
  },
  {
    path: "/profile",
    name: "profile",
    component: () => import("@/views/pages/ProfilePage.vue"),
    meta: {
      requiresAuth: true,
    },
  },
  {
    path: "/profile/settings",
    name: "profile-settings",
    component: () => import("@/views/pages/AdditionalSettingsPage.vue"),
    meta: { requiresAuth: true },
  },
  {
    path: "/feedback",
    name: "feedback",
    beforeEnter: async () =>
      (await fetchFeedbackAvailability()) || "/library/collection",
    component: () => import("@/views/pages/FeedbackPage.vue"),
    meta: {
      requiresAuth: true,
      // Внизу — своя кнопка «Отправить» (эталон), таб-бар прячем
      hideMobileTabBar: true,
    },
  },
  {
    path: "/friends",
    name: "friends",
    component: () => import("@/views/pages/FriendsPage.vue"),
    meta: {
      requiresAuth: true,
    },
  },
  {
    path: "/chat/:userId?",
    name: "chat",
    component: () => import("@/views/pages/ChatPage.vue"),
    meta: {
      requiresAuth: true,
    },
  },
  {
    path: "/:pathMatch(.*)*",
    name: "not-found",
    redirect: "/library/collection",
  },
];

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes,
  scrollBehavior(to, from, savedPosition) {
    if (savedPosition) {
      return savedPosition;
    }

    if (to.hash && to.name !== "reset-password") {
      return { el: to.hash, behavior: "smooth" };
    }

    if (
      to.name === "admin" &&
      from.name === "admin" &&
      to.query.tab === from.query.tab
    ) {
      return false;
    }

    return { top: 0, left: 0 };
  },
});

router.beforeEach(async (to, _, next) => {
  const store = useMainStore();

  if (!store.user.isAuthLoaded) {
    try {
      await store.fetchUser();
      //eslint-disable-next-line
    } catch {}
  }

  const requiresAuth = to.matched.some((record) => record.meta.requiresAuth);
  const guestOnly = to.matched.some((record) => record.meta.guest);

  if (
    to.matched.some((record) => record.meta.requiresAdmin) &&
    store.isLoggedIn &&
    store.userData?.role !== "ADMIN"
  ) {
    next("/library/collection");

    return;
  }

  if (requiresAuth && !store.isLoggedIn) {
    next(
      store.authUnavailable
        ? { path: "/login", query: { redirect: to.fullPath } }
        : "/login"
    );

    return;
  }

  if (guestOnly && store.isLoggedIn) {
    next("/library/collection");

    return;
  }

  next();
});

function redirectAfterSessionExpiry(): void {
  const { matched, path } = router.currentRoute.value;

  // При первой навигации решение уже принимает guard.
  if (matched.length && path !== "/login") {
    void router.replace("/login");
  }
}

window.addEventListener("auth:logout", redirectAfterSessionExpiry);
import.meta.hot?.dispose(() => {
  window.removeEventListener("auth:logout", redirectAfterSessionExpiry);
});

export default router;
