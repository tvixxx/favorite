import { Injectable } from '@nestjs/common';
import type { ContentKind } from '../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';
import { TtlCache } from '../common/utils/ttl-cache';
import { ViewerPageCache } from './viewer-page-cache';
import { dataRevision } from '../common/utils/data-revision';
import {
  BadgeService,
  type LeaderboardBadgePreview,
} from '../badge/badge.service';
import {
  LeaderboardMovieSortBy,
  LeaderboardMovieSortOrder,
  LeaderboardQueryDto,
  LeaderboardSortBy,
  LeaderboardSortOrder,
  LeaderboardTopMoviesQueryDto,
} from './dto';

export interface LeaderboardUserItemDto {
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

export interface LeaderboardTopUsersResponseDto {
  items: LeaderboardUserItemDto[];
  myRank: number | null;
  previousScore: number | null;
  total: number;
  limit: number;
  offset: number;
}

export interface LeaderboardMovieItemDto {
  contentKind?: ContentKind | null;
  rank: number;
  movieId: string;
  title: string;
  isSerial: boolean;
  publishDate: string | null;
  posterUrl: string | null;
  /** null, если ни у кого нет personal_rate по этому фильму */
  avgPersonalRate: number | null;
  ratingsCount: number;
  inCollection: boolean;
}

export interface LeaderboardTopMoviesResponseDto {
  items: LeaderboardMovieItemDto[];
  collectionCount: number;
  total: number;
  limit: number;
  offset: number;
}

const LEADERBOARD_TTL_MS = 30_000;
const MAX_PAGE_SIZE = 20;

export interface FirstPageSizes {
  users: number;
  movies: number;
  hasMore: boolean;
}

@Injectable()
export class LeaderboardService {
  private readonly sizesCache = new TtlCache<FirstPageSizes>(
    LEADERBOARD_TTL_MS,
  );
  private readonly topUsersCache =
    new ViewerPageCache<LeaderboardTopUsersResponseDto>(LEADERBOARD_TTL_MS);
  private readonly topMoviesCache =
    new ViewerPageCache<LeaderboardTopMoviesResponseDto>(LEADERBOARD_TTL_MS);
  private readonly badgeCache = new TtlCache<
    Map<string, LeaderboardBadgePreview[]>
  >(LEADERBOARD_TTL_MS);

  constructor(
    private readonly prismaService: PrismaService,
    private readonly badgeService: BadgeService,
  ) {}

  public firstPageSizes(): Promise<FirstPageSizes> {
    return this.sizesCache.wrap(
      String(dataRevision(this.prismaService)),
      async () => {
        const [sizes] = await this.prismaService.$queryRaw<
          Pick<FirstPageSizes, 'users' | 'movies'>[]
        >`
        SELECT
          (SELECT count(*)::int FROM (
            SELECT DISTINCT user_id FROM user_movies ORDER BY user_id LIMIT ${MAX_PAGE_SIZE + 1}
          ) AS participants) AS users,
          (SELECT count(*)::int FROM (SELECT 1 FROM movies LIMIT ${MAX_PAGE_SIZE + 1}) AS titles) AS movies
      `;
        return {
          users: Math.min(sizes.users, MAX_PAGE_SIZE),
          movies: Math.min(sizes.movies, MAX_PAGE_SIZE),
          hasMore: sizes.users > MAX_PAGE_SIZE || sizes.movies > MAX_PAGE_SIZE,
        };
      },
    );
  }

  public getTopUsers(
    query: LeaderboardQueryDto,
    viewerId: string | null = null,
  ): Promise<LeaderboardTopUsersResponseDto> {
    const limit = Math.min(
      Math.max(query.limit ?? MAX_PAGE_SIZE, 1),
      MAX_PAGE_SIZE,
    );
    const offset = Math.max(query.offset ?? 0, 0);
    const sortBy = query.sortBy ?? LeaderboardSortBy.TOTAL_SCORE;
    const sortOrder = query.sortOrder ?? LeaderboardSortOrder.DESC;
    const revision = dataRevision(this.prismaService);
    const options = {
      limit,
      offset,
      sortBy,
      sortOrder,
      includeBadges: query.includeBadges,
    };
    return this.topUsersCache.get(
      JSON.stringify([revision, options]),
      viewerId,
      (ids) => this.computeTopUsers(options, ids, revision),
    );
  }

  private async computeTopUsers(
    { limit, offset, sortBy, sortOrder, includeBadges }: LeaderboardQueryDto,
    viewerIds: string[],
    revision: number,
  ): Promise<(viewerId: string | null) => LeaderboardTopUsersResponseDto> {
    // Одна команда даёт страницу и total из одного снимка БД, включая пустую страницу.
    const [result] = await this.prismaService.$queryRaw<
      Array<{
        items: Omit<LeaderboardUserItemDto, 'badges'>[];
        ranks: Record<string, number> | null;
        previousScore: number | null;
        total: number;
      }>
    >`
      WITH aggregated AS (
        SELECT u.id AS "userId", u."fullName" AS "displayName", u.created_at AS "registeredAt",
          count(*) FILTER (WHERE NOT m.is_serial)::int AS "filmsCount",
          count(*) FILTER (WHERE m.is_serial)::int AS "serialsTotal",
          count(*) FILTER (WHERE m.is_serial AND um.watch_status = 'COMPLETED')::int AS "serialsCompleted"
        FROM user_movies um JOIN users u ON u.id = um.user_id JOIN movies m ON m.id = um.movie_id
        GROUP BY u.id
      ), scored AS (
        SELECT *, "filmsCount" + "serialsCompleted" AS "totalScore",
          CASE ${sortBy}::text
            WHEN 'registeredAt' THEN extract(epoch FROM "registeredAt")
            WHEN 'films' THEN "filmsCount"
            WHEN 'serialsCompleted' THEN "serialsCompleted"
            WHEN 'serialsTotal' THEN "serialsTotal"
            ELSE "filmsCount" + "serialsCompleted"
          END AS sort_value
        FROM aggregated
      ), ranked AS (
        SELECT "userId", "displayName", "registeredAt" AT TIME ZONE 'UTC' AS "registeredAt", "filmsCount", "serialsTotal", "serialsCompleted", "totalScore",
          row_number() OVER (ORDER BY
            CASE WHEN ${sortOrder}::text = 'asc' THEN sort_value END ASC,
            CASE WHEN ${sortOrder}::text = 'desc' THEN sort_value END DESC, "userId" ASC)::int AS rank
        FROM scored
      ), page AS (
        SELECT * FROM ranked
        ORDER BY rank LIMIT ${limit} OFFSET ${offset}
      )
      SELECT count(*)::int AS total,
        jsonb_object_agg("userId", rank) FILTER (WHERE "userId" = ANY(${viewerIds}::text[])) AS ranks,
        max("totalScore") FILTER (WHERE rank = ${offset}) AS "previousScore",
        COALESCE((SELECT jsonb_agg(to_jsonb(page) ORDER BY rank) FROM page), '[]'::jsonb) AS items
      FROM ranked
    `;
    const ids = result.items.map((row) => row.userId);
    const badges =
      includeBadges !== 'false'
        ? await this.badgeCache.wrap(JSON.stringify([revision, ids]), () =>
            this.badgeService.getTopUnlockedBadgesForUsers(ids, 6),
          )
        : null;
    const items = result.items.map((row) => ({
      ...row,
      registeredAt: new Date(row.registeredAt).toISOString(),
      badges: badges?.get(row.userId) ?? [],
    }));

    return (viewerId) => ({
      items,
      myRank: viewerId ? (result.ranks?.[viewerId] ?? null) : null,
      previousScore: result.previousScore,
      total: result.total,
      limit,
      offset,
    });
  }

  public getTopMovies(
    query: LeaderboardTopMoviesQueryDto,
    viewerId: string | null = null,
  ): Promise<LeaderboardTopMoviesResponseDto> {
    return this.topMoviesCache.get(
      JSON.stringify([dataRevision(this.prismaService), query]),
      viewerId,
      (ids) => this.computeTopMovies(query, ids),
    );
  }

  private async computeTopMovies(
    query: LeaderboardTopMoviesQueryDto,
    viewerIds: string[],
  ): Promise<(viewerId: string | null) => LeaderboardTopMoviesResponseDto> {
    const limit = Math.min(
      Math.max(query.limit ?? MAX_PAGE_SIZE, 1),
      MAX_PAGE_SIZE,
    );
    const offset = Math.max(query.offset ?? 0, 0);
    const sortBy = query.sortBy ?? LeaderboardMovieSortBy.AVG_PERSONAL_RATE;
    const sortOrder = query.sortOrder ?? LeaderboardMovieSortOrder.DESC;
    const rateMin = Math.min(
      query.personalRateMin ?? 0,
      query.personalRateMax ?? 10,
    );
    const rateMax = Math.max(
      query.personalRateMin ?? 0,
      query.personalRateMax ?? 10,
    );
    const genres = (query.genres ?? []).map((genre) =>
      genre === 'Sci_fi' ? 'Sci-fi' : genre,
    );
    const countries = query.countryCodes ?? [];
    const actors = query.actorIds ?? [];
    const from = query.publishDateFrom ? new Date(query.publishDateFrom) : null;
    const to = query.publishDateTo ? new Date(query.publishDateTo) : null;
    const [result] = await this.prismaService.$queryRaw<
      Array<{
        items: Omit<LeaderboardMovieItemDto, 'inCollection'>[];
        collections: Record<
          string,
          { count: number; ids: string[] | null }
        > | null;
        total: number;
      }>
    >`
      WITH aggregated AS (
        SELECT m.id AS "movieId", m.title, m.is_serial AS "isSerial", m.content_kind AS "contentKind", m.publish_date AS "publishDate",
          p.url AS "posterUrl", avg(um.personal_rate)::float8 AS "avgPersonalRate",
          count(um.personal_rate)::int AS "ratingsCount"
        FROM movies m LEFT JOIN movie_posters p ON p.id = m.poster_id
          LEFT JOIN user_movies um ON um.movie_id = m.id
            AND um.personal_rate IS NOT NULL
        WHERE (${genres.length} = 0 OR m.genres::text[] && ${genres}::text[])
          AND (${countries.length} = 0 OR m.country_codes::text[] && ${countries}::text[])
          AND (${from}::timestamp IS NULL OR m.publish_date >= ${from})
          AND (${to}::timestamp IS NULL OR m.publish_date <= ${to})
          AND (${actors.length} = 0 OR EXISTS (
            SELECT 1 FROM "_movie_actors" ma WHERE ma."B" = m.id AND ma."A" = ANY(${actors}::text[])
          ))
        GROUP BY m.id, p.url
      ), filtered AS (
        SELECT *, CASE ${sortBy}::text
          WHEN 'ratingsCount' THEN "ratingsCount"
          WHEN 'publishDate' THEN coalesce(extract(epoch FROM "publishDate"), 0)
          ELSE coalesce("avgPersonalRate", 0)
        END AS sort_value
        FROM aggregated
        WHERE coalesce("avgPersonalRate", 0) BETWEEN ${rateMin} AND ${rateMax}
      ), page AS (
        SELECT "movieId", title, "isSerial", "contentKind", "publishDate" AT TIME ZONE 'UTC' AS "publishDate", "posterUrl", "avgPersonalRate", "ratingsCount",
          row_number() OVER (ORDER BY
            CASE WHEN ${sortBy}::text = 'title' AND ${sortOrder}::text = 'asc' THEN lower(title) END COLLATE "ru-x-icu" ASC,
            CASE WHEN ${sortBy}::text = 'title' AND ${sortOrder}::text = 'desc' THEN lower(title) END COLLATE "ru-x-icu" DESC,
            CASE WHEN ${sortBy}::text <> 'title' AND ${sortOrder}::text = 'asc' THEN sort_value END ASC,
            CASE WHEN ${sortBy}::text <> 'title' AND ${sortOrder}::text = 'desc' THEN sort_value END DESC,
            "movieId" ASC)::int AS rank
        FROM filtered
        ORDER BY rank LIMIT ${limit} OFFSET ${offset}
      ), membership AS (
        SELECT um.user_id, count(*)::int AS count,
          array_agg(um.movie_id) FILTER (WHERE um.movie_id IN (SELECT "movieId" FROM page)) AS ids
        FROM user_movies um JOIN filtered f ON f."movieId" = um.movie_id
        WHERE um.user_id = ANY(${viewerIds}::text[])
        GROUP BY um.user_id
      )
      SELECT count(*)::int AS total,
        (SELECT jsonb_object_agg(user_id, jsonb_build_object('count', count, 'ids', ids))
          FROM membership) AS collections,
        COALESCE((SELECT jsonb_agg(to_jsonb(page) ORDER BY rank) FROM page), '[]'::jsonb) AS items
      FROM filtered
    `;
    const items = result.items.map((row) => ({
      ...row,
      publishDate: row.publishDate
        ? new Date(row.publishDate).toISOString()
        : null,
    }));

    return (viewerId) => {
      const collection = viewerId ? result.collections?.[viewerId] : undefined;
      const saved = new Set(collection?.ids);

      return {
        items: items.map((item) => ({
          ...item,
          inCollection: saved.has(item.movieId),
        })),
        collectionCount: collection?.count ?? 0,
        total: result.total,
        limit,
        offset,
      };
    };
  }
}
