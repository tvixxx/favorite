import type { RouteLocationNormalizedLoaded } from "vue-router";

export interface LeaderboardHeroMeta {
  title: string;
  subtitle: string;
  kind: "users" | "movies";
}

export const LEADERBOARD_HERO_USERS: LeaderboardHeroMeta = {
  title: "Топ",
  subtitle: "Фильмы + завершённые сериалы",
  kind: "users",
};

export const LEADERBOARD_HERO_MOVIES: LeaderboardHeroMeta = {
  title: "Топ",
  subtitle: "Средняя оценка зрителей из 10",
  kind: "movies",
};

export function getLeaderboardHeroMeta(
  route: RouteLocationNormalizedLoaded
): LeaderboardHeroMeta | undefined {
  const raw = route.meta.leaderboardHero;

  if (!raw || typeof raw !== "object") {
    return undefined;
  }

  return raw as LeaderboardHeroMeta;
}
