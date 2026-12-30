import { PLURAL, pluralForm, type PluralForms } from "@/utils/plural.utils";
import type { LeaderboardMovieRow } from "@/stores/leaderboard";

export const formatCount = new Intl.NumberFormat("ru-RU", { useGrouping: true })
  .format;

export function quantity(count: number, forms: PluralForms): string {
  return `${formatCount(count)}\u00a0${pluralForm(count, forms)}`;
}

export const points = (count: number) => quantity(count, PLURAL.point);
export const votes = (count: number) =>
  quantity(count, ["оценка", "оценки", "оценок"]);

export function rating(row: LeaderboardMovieRow): string | null {
  return row.avgPersonalRate === null || row.ratingsCount === 0
    ? null
    : row.avgPersonalRate.toFixed(1).replace(".", ",");
}

export function pageNumber(input: string, last: number): number | null {
  const clean = input.trim().replace(/[ \u00a0\u202f]/g, "");
  const page = Number(clean);

  return /^\d+$/.test(clean) &&
    Number.isSafeInteger(page) &&
    page >= 1 &&
    page <= last
    ? page
    : null;
}

export function pageForRank(rank: number, pageSize: number): number {
  return Math.ceil(rank / pageSize);
}
