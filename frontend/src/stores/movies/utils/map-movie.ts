import {
  Movie,
  MovieApiResponse,
  UserMovie,
  UserMovieApiResponse,
} from "@/stores";

export function mapMovieFromApi(raw: MovieApiResponse): Movie {
  return {
    id: raw.id,
    inCollection: raw.inCollection,
    createdById: raw.createdById,
    title: raw.title,
    titleEn: raw.titleEn,
    originalTitle: raw.originalTitle,
    descriptionLanguage: raw.descriptionLanguage,
    tvdbId: raw.tvdbId,
    tvdbType: raw.tvdbType,
    description: raw.description,
    isSerial: raw.isSerial,
    contentKind: raw.contentKind ?? null,
    seasonCount: raw.seasonCount ?? undefined,
    episodeCount: raw.episodeCount ?? undefined,
    countryCodes: raw.countryCodes ?? [],
    genres: raw.genres ?? [],
    publishDate: raw.publishDate,
    imageUrl: raw.poster?.url ?? "",
    imageThumbnailUrl: raw.poster?.thumbnailUrl ?? undefined,
    posterAssetId: raw.poster?.assetId ?? null,
    createdAt: raw.createdAt,
    updatedAt: raw.updatedAt,
    actors: raw.actors,
    reviews: raw.reviews,
    averageRating: raw.averageRating ?? null,
    _count: raw._count,
  };
}

// Маппит массив ответов API.
export function mapMoviesFromApi(raw: MovieApiResponse[]): Movie[] {
  return raw.map(mapMovieFromApi);
}

// Преобразует ответ API UserMovie в FE модель
export function mapUserMovieFromApi(raw: UserMovieApiResponse): UserMovie {
  return {
    id: raw.id,
    userId: raw.userId,
    updatedAt: raw.updatedAt,
    movieId: raw.movieId,
    isFavorite: raw.isFavorite,
    seeLater: raw.seeLater,
    personalRate: raw.personalRate,
    watchStatus: raw.watchStatus,
    currentSeason: raw.currentSeason,
    currentEpisode: raw.currentEpisode,
    addedAt: raw.addedAt,
    lastWatchedAt: raw.lastWatchedAt,
    startedAt: raw.startedAt ?? null,
    completedAt: raw.completedAt,
    droppedAt: raw.droppedAt ?? null,
    movie: mapMovieFromApi(raw.movie),
  };
}

// Маппит массив UserMovie
export function mapUserMoviesFromApi(raw: UserMovieApiResponse[]): UserMovie[] {
  return raw.map(mapUserMovieFromApi);
}
