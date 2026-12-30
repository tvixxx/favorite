import { defineStore } from "pinia";
import { computed, shallowRef } from "vue";
import { useLeaderboardPage, type LeaderboardPage } from "./useLeaderboardPage";

export type LeaderboardSortBy =
  | "totalScore"
  | "registeredAt"
  | "films"
  | "serialsCompleted"
  | "serialsTotal";

export type LeaderboardSortOrder = "asc" | "desc";

export interface LeaderboardBadgePreview {
  id: string;
  title: string;
  icon: string;
  tier: "bronze" | "silver" | "gold" | "platinum";
  category: string;
}

export interface LeaderboardUserRow {
  rank: number;
  userId: string;
  displayName: string;
  registeredAt: string;
  filmsCount: number;
  serialsTotal: number;
  serialsCompleted: number;
  totalScore: number;
  badges: LeaderboardBadgePreview[];
}

export interface LeaderboardTopUsersResponse
  extends LeaderboardPage<LeaderboardUserRow> {
  myRank: number | null;
  previousScore: number | null;
}

export const useLeaderboardStore = defineStore("leaderboard", () => {
  const sortBy = shallowRef<LeaderboardSortBy>("totalScore");
  const sortOrder = shallowRef<LeaderboardSortOrder>("desc");
  const ranking = useLeaderboardPage<
    LeaderboardUserRow,
    LeaderboardTopUsersResponse
  >(
    "top-users",
    () =>
      new URLSearchParams({
        sortBy: sortBy.value,
        sortOrder: sortOrder.value,
        includeBadges: "false",
      })
  );
  const myRank = computed(() => ranking.page.value?.myRank);
  const previousScore = computed(
    () => ranking.page.value?.previousScore ?? null
  );
  const limit = computed(() => ranking.page.value?.limit ?? ranking.pageSize);

  async function setSort(
    by: LeaderboardSortBy,
    order: LeaderboardSortOrder
  ): Promise<void> {
    sortBy.value = by;
    sortOrder.value = order;
    ranking.reset();
    await ranking.setPage(1);
  }

  return {
    ...ranking,
    sortBy,
    sortOrder,
    myRank,
    previousScore,
    limit,
    fetchTopUsers: ranking.reload,
    setSort,
  };
});
