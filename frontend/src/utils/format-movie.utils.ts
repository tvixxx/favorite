import { countriesLabelsRu } from "@/constants/countries/production-countries";
import { formatYear } from "./date.utils";
import { contentTypeLabel, type ContentKind } from "./content-kind";

export function formatAverageRating(
  value: number | null | undefined
): string | null {
  if (value == null || Number.isNaN(Number(value))) {
    return null;
  }

  return Number(value).toFixed(1).replace(".", ",");
}

interface MovieCardLike {
  contentKind?: ContentKind | null;
  title: string;
  isSerial?: boolean;
  publishDate?: Date | string | null;
  countryCodes?: string[] | null;
}

/** Заголовок карточки: название + пометка «(сериал)» */
export function movieCardTitle(movie: MovieCardLike): string {
  if (movie.contentKind && movie.contentKind !== "GENERAL")
    return `${movie.title} (${contentTypeLabel(movie).toLowerCase()})`;

  return `${movie.title}${movie.isSerial ? " (сериал)" : ""}`;
}

/** Год выпуска и страны производства на карточке. */
export function movieCardMeta(movie: MovieCardLike): string {
  const parts: string[] = [];

  if (movie.publishDate) {
    parts.push(formatYear(movie.publishDate));
  }

  if (movie.countryCodes?.length) {
    parts.push(countriesLabelsRu(movie.countryCodes));
  }

  return parts.join("\u2002");
}
