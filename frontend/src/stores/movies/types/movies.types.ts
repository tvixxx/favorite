import { Genre } from "@/components/Genres/constants/genres.constants";
import type { Actor } from "@/stores";
import type { ContentKind } from "@/utils/content-kind";

export interface MoviePoster {
  url: string;
  thumbnailUrl?: string | null;
  assetId?: string | null;
}

// Enum для статуса просмотра
export enum WatchStatus {
  NOT_STARTED = "NOT_STARTED",
  WATCHING = "WATCHING",
  COMPLETED = "COMPLETED",
  DROPPED = "DROPPED",
}

// API ответ для Movie (общие данные фильма)
export interface MovieApiResponse {
  inCollection?: boolean;
  titleEn?: string | null;
  originalTitle?: string | null;
  descriptionLanguage?: "ru" | "en";
  tvdbId?: number | null;
  tvdbType?: "movie" | "series" | null;
  contentKind?: ContentKind | null;
  id: string;
  createdById?: string | null;
  title: string;
  description: string;
  countryCodes: string[];
  genres: Genre[];
  publishDate: string | null;
  isSerial: boolean;
  seasonCount?: number;
  episodeCount?: number;
  posterId: string | null;
  createdAt: string;
  updatedAt: string;
  poster: MoviePoster | null;
  actors?: Actor[];
  reviews?: Review[];
  /** Средний балл отзывов (1–10), с бэкенда на списках и деталях */
  averageRating?: number | null;
  _count?: {
    reviews: number;
    actors: number;
  };
}

// FE модель Movie (общие данные)
export interface Movie {
  inCollection?: boolean;
  titleEn?: string | null;
  originalTitle?: string | null;
  descriptionLanguage?: "ru" | "en";
  tvdbId?: number | null;
  tvdbType?: "movie" | "series" | null;
  updatedAt?: string;
  contentKind?: ContentKind | null;
  id: string;
  createdById?: string | null;
  title: string;
  description: string;
  countryCodes: string[];
  genres: Genre[];
  publishDate: string | null;
  isSerial: boolean;
  seasonCount?: number;
  episodeCount?: number;
  imageUrl: string;
  imageThumbnailUrl?: string;
  posterAssetId?: string | null;
  createdAt: string;
  actorIds?: string[];
  actors?: Actor[];
  reviews?: Review[];
  averageRating?: number | null;
  _count?: {
    reviews: number;
    actors: number;
  };
}

export type CreateMoviePayload = Partial<Movie> & {
  collection?: Partial<
    Pick<
      UserMovie,
      | "isFavorite"
      | "seeLater"
      | "personalRate"
      | "watchStatus"
      | "currentSeason"
      | "currentEpisode"
    >
  >;
};

// API ответ для UserMovie (персональные данные пользователя)
export interface UserMovieApiResponse {
  id: string;
  userId: string;
  movieId: string;
  isFavorite: boolean;
  seeLater: boolean;
  personalRate: number | null;
  watchStatus: WatchStatus;
  currentSeason: number | null;
  currentEpisode: number | null;
  addedAt: string;
  lastWatchedAt: string | null;
  startedAt: string | null;
  completedAt: string | null;
  droppedAt: string | null;
  createdAt: string;
  updatedAt: string;
  movie: MovieApiResponse;
}

// FE модель UserMovie (персональные данные)
export interface UserMovie {
  id: string;
  updatedAt?: string;
  userId: string;
  movieId: string;
  isFavorite: boolean;
  seeLater: boolean;
  personalRate: number | null;
  watchStatus: WatchStatus;
  currentSeason: number | null;
  currentEpisode: number | null;
  addedAt: string;
  lastWatchedAt: string | null;
  startedAt: string | null;
  completedAt: string | null;
  droppedAt: string | null;
  movie: Movie;
}

export interface Review {
  isSpoiler?: boolean;
  hiddenAt?: string | null;
  moderationReason?: string | null;
  id: string;
  text: string;
  rate: number;
  userId: string;
  movieId: string;
  createdAt?: string;
  updatedAt?: string;
  /** Автор отзыва — бэкенд отдаёт его в include */
  user?: {
    id: string;
    fullName?: string;
    email?: string;
  };
}

export interface MoviesStats {
  allMovies: number;
  allFavorites: number;
  allSerials: number;
  allSeeLater: number;
}

export interface UserMoviesStats {
  totalMovies: number;
  totalFavorites: number;
  totalSeeLater: number;
  totalWatching: number;
  totalCompleted: number;
  totalSerials: number;
}

export interface UserMoviesAnalyticsTopGenre {
  genre: Genre;
  count: number;
}

export interface UserMoviesAnalyticsContinueWatchingItem {
  movieId: string;
  title: string;
  posterUrl?: string | null;
  currentSeason: number | null;
  currentEpisode: number | null;
  seasonCount: number | null;
  episodeCount: number | null;
}

export interface UserMoviesAnalytics {
  totalTitles: number;
  totalMovies: number;
  totalSerials: number;
  addedLast7Days: number;
  addedLast30Days: number;
  watchingSerialsCount: number;
  seeLaterCount: number;
  statusBreakdown: {
    notStarted: number;
    watching: number;
    completed: number;
    dropped: number;
  };
  completionRate: number;
  topGenres: UserMoviesAnalyticsTopGenre[];
  continueWatching: UserMoviesAnalyticsContinueWatchingItem[];
}

export interface MoviesFilters {
  missingOnly?: boolean;
  contentKind?: ContentKind;
  isSerial?: boolean;
  genres?: Genre[];
  countryCodes?: string[];
  publishDateFrom?: string;
  publishDateTo?: string;
  actorIds?: string[];
}

export interface UserMoviesFilters {
  contentKind?: ContentKind;
  genres?: Genre[];
  countryCodes?: string[];
  personalRateMin?: number;
  personalRateMax?: number;
  publishDateFrom?: string;
  publishDateTo?: string;
  isFavorite?: boolean;
  seeLater?: boolean;
  watchStatus?: WatchStatus;
  isSerial?: boolean;
}
