<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { RouterView, useRoute } from "vue-router";
import BaseIcon from "@/components/BaseIcon/BaseIcon.vue";
import HeroHeader from "@/components/HeroHeader/HeroHeader.vue";
import type { Section } from "@/components/HeroHeader/scenes";
import { LIBRARY_NAV_ITEMS } from "@/constants/libraryNav";
import { useMainStore } from "@/state/state";
import {
  useActorsStore,
  useMoviesStore,
  useUserListsStore,
  useUserMoviesStore,
} from "@/stores";
import { getUserPreference, getLayouts } from "@/utils/userPreferences";
import type { DiaryStats } from "@/services/watch-diary";

const route = useRoute();
const mainStore = useMainStore();
const actorsStore = useActorsStore();
const userMoviesStore = useUserMoviesStore();
const catalog = useMoviesStore();
const lists = useUserListsStore();
const userId = computed(() => mainStore.userData?.id || "");
const isCollection = computed(() => route.name === "library-collection");
const navigation = ref<HTMLElement | null>(null);
const visibleLibraryNavItems = computed(() =>
  LIBRARY_NAV_ITEMS.filter(
    (item) =>
      item.to !== "/library/actors" ||
      getUserPreference(mainStore.userData, "showActorsSection")
  )
);

const diaryStats = ref<DiaryStats | null>(null);

watch([userId, () => route.name], () => {
  diaryStats.value = null;
});

const loadCollectionStats = (): void => {
  if (isCollection.value && userId.value && !userMoviesStore.isStatsLoading) {
    void userMoviesStore.fetchUserMoviesStats(userId.value).catch(() => {});
  }
};

function revealCurrentSection(): void {
  const nav = navigation.value;

  if (!nav || nav.scrollWidth <= nav.clientWidth) return;

  const active = nav.querySelector(".library-subnav__chip--active");

  if (!active) return;

  const chip = active.getBoundingClientRect();
  const bar = nav.getBoundingClientRect();

  if (chip.left < bar.left || chip.right > bar.right) {
    nav.scrollLeft += chip.left - bar.left + (chip.width - bar.width) / 2;
  }
}

onMounted(() => {
  loadCollectionStats();
  revealCurrentSection();
});

watch([() => route.path, visibleLibraryNavItems], revealCurrentSection, {
  flush: "post",
});

watch([userId, isCollection], () => loadCollectionStats());

watch(
  () => {
    const name = route.name;
    const raw = route.params.actorId;
    const actorId = typeof raw === "string" ? raw : "";

    return { name, actorId };
  },
  async ({ name, actorId }) => {
    if (name === "library-actor" && actorId) {
      await actorsStore.fetchActorById(actorId);
    } else {
      actorsStore.clearDetailActor();
    }
  },
  { immediate: true }
);

const section = computed<Section>(() => {
  switch (route.name) {
    case "library-diary":
      return "diary";
    case "library-actors":
      return "actors";
    case "library-lists":
      return "lists";
    case "library-catalog":
    case "library-actor":
      return "catalog";
    default:
      return "collection";
  }
});
const title = computed(() => {
  if (route.name === "library-actor") {
    const actor = actorsStore.detailActor;

    return actor && actor.id === route.params.actorId
      ? "Фильмы: " + actor.name
      : "Фильмы актёра";
  }

  if (section.value === "diary") return "Дневник";

  const meta = route.meta.libraryHero;

  return meta &&
    typeof meta === "object" &&
    "title" in meta &&
    typeof meta.title === "string"
    ? meta.title
    : "Медиатека";
});
const count = computed(() => {
  switch (section.value) {
    case "collection":
      return userMoviesStore.stats?.totalMovies;
    case "actors":
      return actorsStore.isActorsError || actorsStore.isPageLoading
        ? undefined
        : actorsStore.actorsPageTotal;
    case "catalog":
      return catalog.isMoviesLoading || catalog.isMoviesError
        ? undefined
        : catalog.totalMovies;
    case "lists":
      return lists.isListLoading || lists.isError
        ? undefined
        : lists.sortedLists.length;
    case "diary":
      return diaryStats.value?.entries;
    default:
      return undefined;
  }
});
const countLabel = computed(() =>
  section.value === "actors" &&
  getLayouts(mainStore.userData).actorsLayout === "FILMS" &&
  count.value != null
    ? "Произведений: " + count.value.toLocaleString("ru-RU")
    : undefined
);
const icons: Record<string, string> = {
  "/library/collection": "ph:squares-four",
  "/library/catalog": "ph:film-slate",
  "/library/actors": "ph:users-three",
  "/library/lists": "ph:bookmarks-simple",
  "/library/diary": "ph:book-open-text",
};

function isLibraryNavActive(to: string): boolean {
  if (to === "/library/actors") {
    return route.path.startsWith("/library/actors");
  }

  return route.path === to;
}
</script>
<template>
  <div class="library-app-layout">
    <div class="library-app-layout__body">
      <div class="library-hero">
        <HeroHeader
          :title="title"
          :section="section"
          :count="count"
          :count-label="countLabel"
        >
          <nav
            ref="navigation"
            class="library-subnav section-nav"
            aria-label="Разделы медиатеки"
          >
            <RouterLink
              v-for="item in visibleLibraryNavItems"
              :key="item.to"
              :to="item.to"
              :aria-label="item.label"
              :title="item.label"
              class="library-subnav__chip section-tab"
              :class="{
                'library-subnav__chip--active': isLibraryNavActive(item.to),
              }"
            >
              <BaseIcon :name="icons[item.to]" :width="18" :height="18" />
              <span>{{ item.label }}</span>
            </RouterLink>
          </nav>
        </HeroHeader>
      </div>
      <main class="library-app-layout__main">
        <RouterView @diary-stats="diaryStats = $event" />
      </main>
    </div>
  </div>
</template>
<style lang="scss" scoped>
@use "@/styles/layout" as *;
@use "@/styles/media" as *;

.library-app-layout {
  @include pageShell(4rem);
  min-height: calc(100dvh - var(--fv-topbar-height));

  @include mediaMax($tablet) {
    min-height: calc(
      100dvh - var(--fv-topbar-height) - var(--fv-mobile-tabbar-height) -
        env(safe-area-inset-bottom, 0px)
    );
    padding-bottom: 16px;
  }
  display: flex;
  flex-direction: column;
  width: 100%;

  &__body {
    display: flex;
    flex-direction: column;
    gap: 14px;
    width: 100%;
    padding-top: 28px;
    @include mediaMax($tablet) {
      padding-top: 18px;
    }
    flex: 1;
  }

  &__main {
    width: 100%;
    min-width: 0;
  }
}

.library-hero {
  @include pageContentContainer;
  min-width: 0;
}
@include mediaMax(900px) {
  .library-subnav__chip :deep(svg) {
    display: none;
  }
}
@include mediaMax(660px) {
  .library-subnav.section-nav {
    width: 100%;
    justify-content: space-between;
  }
  .library-subnav__chip.section-tab :deep(svg) {
    display: block;
  }
  .library-subnav__chip.section-tab:not(.library-subnav__chip--active) {
    width: 38px;
    padding-inline: 0;
    span {
      display: none;
    }
  }
  .library-subnav__chip--active span {
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .library-subnav__chip--active.section-tab {
    min-width: 0;
    flex-shrink: 1;
  }
}
@include mediaMax(400px) {
  .library-subnav__chip--active.section-tab :deep(svg) {
    display: none;
  }
  .library-subnav__chip.section-tab:not(.library-subnav__chip--active) {
    width: 34px;
  }
}
</style>
