<script setup lang="ts">
import { computed, useTemplateRef } from "vue";
import { RouterView, useRoute, useRouter } from "vue-router";
import LeaderboardHeader from "@/components/Leaderboard/LeaderboardHeader.vue";
import LeaderboardPager from "@/components/Leaderboard/LeaderboardPager.vue";
import { useLeaderboardNavigation } from "@/components/Leaderboard/useLeaderboardNavigation";
import { formatCount } from "@/components/Leaderboard/ranking";
import StateBlock from "@/components/StateBlock/StateBlock.vue";
import BaseIcon from "@/components/BaseIcon/BaseIcon.vue";
import {
  getLeaderboardHeroMeta,
  LEADERBOARD_HERO_USERS,
} from "@/router/leaderboardHeroMeta";

const route = useRoute();
const router = useRouter();
const meta = computed(
  () => getLeaderboardHeroMeta(route) ?? LEADERBOARD_HERO_USERS
);
const films = computed(() => meta.value.kind === "movies");
const results = useTemplateRef<HTMLElement>("results");
const {
  users,
  movies,
  active,
  online,
  userId,
  previewSize,
  showPager,
  navigate,
  goToMe,
  retry,
} = useLeaderboardNavigation(films, results);
const initial = computed(() => !active.value.page && active.value.isLoading);
const busy = computed(() => active.value.isLoading || !online.value);
const changingPage = computed(
  () =>
    active.value.isLoading &&
    active.value.pendingPage !== active.value.currentPage
);
const mineDisabled = computed(
  () =>
    users.isLoading ||
    (!online.value && !users.items.some((row) => row.userId === userId.value))
);
const noData = computed(() => !initial.value && !active.value.items.length);
const failed = computed(() => active.value.failedPage);
const pagination = computed(() => ({
  total: active.value.total,
  page: active.value.currentPage,
  pageSize: active.value.pageSize,
  myRank: films.value ? null : users.myRank,
  busy: busy.value,
  loading: initial.value,
}));
const info = computed(() => {
  if (!online.value) return "Нет сети. Показываем загруженные данные.";
  if (failed.value !== null)
    return failed.value === active.value.currentPage
      ? "Не удалось обновить рейтинг"
      : `Страница ${formatCount(failed.value)} не загрузилась`;

  return "";
});
const state = computed(() => {
  if (!online.value || active.value.isError)
    return {
      icon: online.value ? "ph:cloud-warning" : "ph:wifi-slash",
      title: online.value ? "Топ не загрузился" : "Нет подключения",
      description: online.value
        ? "Сервер не ответил. Попробуйте загрузить рейтинг ещё раз."
        : "Проверьте интернет. Когда связь вернётся, загрузим рейтинг.",
      actions: [
        {
          label: online.value ? "Повторить" : "Проверить соединение",
          icon: "ph:arrow-clockwise",
          onClick: retry,
          loading: active.value.isLoading,
        },
      ],
    };

  return {
    icon: films.value ? "ph:film-slate" : "ph:users-three",
    title: films.value ? "В топе пока нет фильмов" : "Участников пока нет",
    description: films.value
      ? "Здесь появятся фильмы и сериалы из каталога."
      : "Добавьте фильм в свою коллекцию, чтобы попасть в рейтинг.",
    actions: [
      {
        label: "Открыть каталог",
        icon: "ph:arrow-right",
        onClick: (): void => {
          void router.push("/library/catalog");
        },
      },
    ],
  };
});
</script>

<template>
  <main class="leaderboard">
    <LeaderboardHeader
      :meta="meta"
      :total="active.page?.total"
      :page="active.currentPage"
      :my-rank="users.myRank"
      :collection-count="movies.collectionCount"
      :loading="initial"
      :busy="busy"
      :mine-disabled="mineDisabled"
      @mine="goToMe"
      @leaders="navigate(1)"
    />
    <StateBlock
      v-if="noData"
      class="empty"
      :variant="!online || active.isError ? 'error' : 'empty'"
      v-bind="state"
    />
    <template v-else>
      <div
        v-if="!initial && info"
        role="status"
        class="notice"
        :class="{ 'notice--below-position': !films && active.currentPage > 1 }"
      >
        <BaseIcon :name="online ? 'ph:warning-circle' : 'ph:wifi-slash'" />
        <span>{{ info }}</span>
        <button type="button" :disabled="active.isLoading" @click="retry">
          {{ online ? "Повторить" : "Проверить сеть" }}
        </button>
      </div>
      <div v-if="showPager" class="top-page">
        <LeaderboardPager v-bind="pagination" @change="navigate" />
        <span
          v-if="!initial && active.isLoading"
          class="progress"
          role="status"
          aria-label="Обновляем рейтинг"
        ></span>
      </div>
      <div
        ref="results"
        class="results"
        tabindex="-1"
        :aria-busy="active.isLoading"
        :inert="initial || changingPage || undefined"
      >
        <RouterView :key="userId" :preview-size="previewSize" />
      </div>
      <LeaderboardPager
        v-if="active.total > active.pageSize"
        v-bind="pagination"
        bottom
        @change="navigate"
      />
      <p
        v-if="
          active.total >= active.pageSize &&
          active.offset + active.items.length === active.total
        "
        class="end"
      >
        Конец рейтинга
      </p>
    </template>
  </main>
</template>

<style lang="scss" scoped>
@use "@/styles/media" as *;
.leaderboard {
  width: 100%;
  max-width: var(--fv-layout-max-width);
  padding: 30px var(--fv-layout-gutter) calc(48px + env(safe-area-inset-bottom));
  margin: auto;
  color: var(--fv-color-text-primary);
  font: 400 16px/1.36 var(--fv-font-ui);
}
.empty {
  margin-top: 26px;
  min-height: 420px;
  padding: 48px 23px;
  border-radius: 22px;
  background: var(--fv-color-bg-primary);
}
.top-page {
  position: relative;
  margin-bottom: 18px;
}
.progress {
  position: absolute;
  bottom: 0;
  left: 8px;
  right: 8px;
  height: 3px;
  border-radius: 2px;
  overflow: hidden;
  background: var(--fv-color-accent-soft);
}
.progress::after {
  content: "";
  display: block;
  width: 40%;
  height: 100%;
  background: var(--fv-color-accent);
  animation: progress 1.2s ease-in-out infinite alternate;
}
@keyframes progress {
  to {
    transform: translateX(150%);
  }
}
@include mediaReducedMotion {
  .progress::after {
    animation: none;
  }
}
.results:focus {
  outline: none;
}
.notice {
  position: sticky;
  top: calc(var(--fv-topbar-height) + 6px);
  z-index: 4;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 8px 16px;
  margin-bottom: 18px;
  background: linear-gradient(
      var(--fv-color-warning-soft),
      var(--fv-color-warning-soft)
    ),
    var(--fv-color-bg-primary);
  border-radius: 14px;
  font-size: 15px;
  font-weight: 500;
}
.notice--below-position {
  top: calc(var(--fv-topbar-height) + 60px);
}
.notice svg {
  flex: none;
}
.notice button {
  cursor: pointer;
  min-height: 40px;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--fv-color-link);
  font: inherit;
  margin-left: auto;
}
.end {
  margin: 24px 0 0;
  text-align: center;
  color: var(--fv-color-text-secondary);
  font-size: 14px;
}
@include mediaMax(1000px) {
  .leaderboard {
    padding-inline: 22px;
  }
}
@include mediaMax(700px) {
  .leaderboard {
    padding: 17px 16px
      calc(40px + var(--fv-mobile-tabbar-height) + env(safe-area-inset-bottom));
  }
  .empty {
    min-height: 360px;
    padding: 34px 18px;
    margin-top: 16px;
  }
  .top-page {
    margin-bottom: 15px;
  }
  .notice {
    font-size: 14px;
    gap: 8px;
    padding: 5px 12px;
    margin-bottom: 14px;
  }
}
</style>
