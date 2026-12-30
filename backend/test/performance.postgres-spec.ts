import { randomUUID } from 'node:crypto';
import { featuresDatabase } from './features-database';
import { UserMovieService } from '../src/user-movie/user-movie.service';
import { LeaderboardService } from '../src/leaderboard/leaderboard.service';
import MovieService from '../src/movie/movie.service';
import type { PrismaService } from '../src/prisma/prisma.service';
import { CollectionQueryDto } from '../src/user-movie/dto/collection-query.dto';
import {
  LeaderboardQueryDto,
  LeaderboardSortBy,
  LeaderboardSortOrder,
  LeaderboardTopMoviesQueryDto,
  LeaderboardMovieSortBy,
  LeaderboardMovieSortOrder,
} from '../src/leaderboard/dto';

let database: Awaited<ReturnType<typeof featuresDatabase>>;
let users: string[];
let movies: string[];
let collection: UserMovieService;
let ranking: LeaderboardService;
beforeAll(async () => {
  database = await featuresDatabase();
});
afterAll(async () => {
  await database?.close();
});
beforeEach(async () => {
  const { prisma } = database;
  await prisma.$executeRawUnsafe('TRUNCATE TABLE users, movies CASCADE');
  users = Array.from({ length: 3 }, () => randomUUID());
  movies = Array.from({ length: 4 }, () => randomUUID());
  for (const [index, id] of users.entries())
    await prisma.user.create({
      data: {
        id,
        email: `${id}@example.test`,
        password: 'not-a-login-hash',
        fullName: `QA ${index}`,
        createdAt: new Date('2026-01-01'),
      },
    });
  for (const [index, id] of movies.entries())
    await prisma.movie.create({
      data: {
        id,
        title: `Тайтл ${index}`,
        description: 'QA',
        titleNormalized: `тайтл ${index}`,
        genres: index % 2 ? ['COMEDY'] : ['DRAMA'],
        countryCodes: index % 2 ? ['US'] : ['RU'],
        isSerial: index >= 2,
        seasonCount: index === 2 ? 2 : null,
        episodeCount: index === 2 ? 10 : null,
      },
    });
  await prisma.userMovie.createMany({
    data: [
      {
        userId: users[0],
        movieId: movies[0],
        personalRate: 8,
        isFavorite: true,
      },
      { userId: users[0], movieId: movies[1], personalRate: null },
      { userId: users[0], movieId: movies[3], watchStatus: 'COMPLETED' },
      { userId: users[1], movieId: movies[0], personalRate: 6 },
      {
        userId: users[1],
        movieId: movies[2],
        watchStatus: 'DROPPED',
        currentSeason: 2,
        currentEpisode: 10,
      },
    ],
  });
  collection = new UserMovieService(prisma as PrismaService);
  ranking = new LeaderboardService(
    prisma as PrismaService,
    { getTopUnlockedBadgesForUsers: () => Promise.resolve(new Map()) } as never,
  );
});

describe('Принадлежность произведения коллекции', () => {
  it('не дублирует уже добавленное произведение и не меняет личную оценку повторным запросом', async () => {
    await expect(
      collection.create(users[0], {
        movieId: movies[0],
        personalRate: 10,
      }),
    ).rejects.toMatchObject({ status: 409 });
    expect(
      await database.prisma.userMovie.count({
        where: { userId: users[0], movieId: movies[0] },
      }),
    ).toBe(1);
    expect(
      await database.prisma.userMovie.findUnique({
        where: { userId_movieId: { userId: users[0], movieId: movies[0] } },
      }),
    ).toMatchObject({ personalRate: 8, isFavorite: true });
  });

  it('добавляет чужое произведение только один раз при двух одновременных запросах', async () => {
    const attempts = await Promise.allSettled([
      collection.create(users[0], { movieId: movies[2] }),
      collection.create(users[0], { movieId: movies[2] }),
    ]);
    expect(attempts.filter((item) => item.status === 'fulfilled')).toHaveLength(
      1,
    );
    const failed = attempts.find(
      (item) => item.status === 'rejected',
    ) as PromiseRejectedResult;
    expect(failed.reason).toMatchObject({ status: 409 });
    expect(
      await database.prisma.userMovie.count({
        where: { userId: users[0], movieId: movies[2] },
      }),
    ).toBe(1);
  });
});

describe('Пагинация и рейтинги на PostgreSQL 18', () => {
  it('выдаёт страницы только владельца и сохраняет total', async () => {
    const first = await collection.pageByUser(
      users[0],
      Object.assign(new CollectionQueryDto(), { limit: 2 }),
    );
    const next = await collection.pageByUser(
      users[0],
      Object.assign(new CollectionQueryDto(), { limit: 2, offset: 2 }),
    );
    expect(first.total).toBe(3);
    expect(first.items).toHaveLength(2);
    expect(next.items).toHaveLength(1);
    expect(
      new Set([...first.items, ...next.items].map((row) => row.movieId)).size,
    ).toBe(3);
    expect(
      [...first.items, ...next.items].every((row) => row.userId === users[0]),
    ).toBe(true);
  });
  it('применяет поиск, избранное и жанр до пагинации', async () => {
    const result = await collection.pageByUser(
      users[0],
      Object.assign(new CollectionQueryDto(), {
        q: 'Тайтл',
        isFavorite: true,
        genres: ['DRAMA'],
        limit: 1,
      }),
    );
    expect(result.total).toBe(1);
    expect(result.items[0].movieId).toBe(movies[0]);
  });
  it('не исполняет SQL из строки поиска', async () => {
    const result = await collection.pageByUser(
      users[0],
      Object.assign(new CollectionQueryDto(), { q: "' OR 1=1 --" }),
    );
    expect(result.total).toBe(0);
    expect(await database.prisma.user.count()).toBe(3);
  });
  it('считает просмотренным сериал со статусом completed без известного числа серий', async () => {
    const result = await ranking.getTopUsers(new LeaderboardQueryDto());
    expect(result.total).toBe(2);
    expect(result.items.find((row) => row.userId === users[0])).toMatchObject({
      filmsCount: 2,
      serialsTotal: 1,
      serialsCompleted: 1,
      totalScore: 3,
    });
  });
  it('не считает брошенный сериал завершённым по одним конечным позициям', async () => {
    const result = await ranking.getTopUsers(new LeaderboardQueryDto());
    expect(result.items.find((row) => row.userId === users[1])).toMatchObject({
      filmsCount: 1,
      serialsCompleted: 0,
      totalScore: 1,
    });
  });
  it('сортирует и считает ранг до выборки страницы', async () => {
    const result = await ranking.getTopUsers(
      Object.assign(new LeaderboardQueryDto(), {
        limit: 1,
        offset: 1,
        sortBy: LeaderboardSortBy.TOTAL_SCORE,
        sortOrder: LeaderboardSortOrder.DESC,
      }),
    );
    expect(result.total).toBe(2);
    expect(result.items).toHaveLength(1);
    expect(result.items[0]).toMatchObject({ userId: users[1], rank: 2 });
  });
  it('делит расчёт страницы между зрителями, сохраняя личные места и коллекции', async () => {
    database.queryDurations.length = 0;
    const people = await Promise.all(
      users.map((id) => ranking.getTopUsers(new LeaderboardQueryDto(), id)),
    );

    expect(people.map((page) => page.myRank)).toEqual([1, 2, null]);
    expect(database.queryDurations).toHaveLength(1);
    database.queryDurations.length = 0;
    const titles = await Promise.all(
      users.map((id) =>
        ranking.getTopMovies(new LeaderboardTopMoviesQueryDto(), id),
      ),
    );

    expect(titles.map((page) => page.collectionCount)).toEqual([3, 2, 0]);
    expect(
      titles.map(
        (page) => page.items.filter((item) => item.inCollection).length,
      ),
    ).toEqual([3, 2, 0]);
    expect(database.queryDurations).toHaveLength(1);
  });

  it('возвращает своё место за пределами страницы и не смешивает зрителей в кэше', async () => {
    const query = Object.assign(new LeaderboardQueryDto(), { limit: 1 });
    const [first, second, absent] = await Promise.all(
      users.map((id) => ranking.getTopUsers(query, id)),
    );
    expect(first.myRank).toBe(1);
    expect(second.myRank).toBe(2);
    expect(absent.myRank).toBeNull();
    expect(second.items.map((row) => row.userId)).toEqual([users[0]]);
    const next = await ranking.getTopUsers({ ...query, offset: 1 }, users[1]);
    expect(next.previousScore).toBe(3);
    expect(next.items[0]).toMatchObject({
      rank: next.myRank,
      userId: users[1],
    });
  });

  it('при равных баллах личное место совпадает с порядком строк на разных страницах', async () => {
    await collection.create(users[2], { movieId: movies[1] });
    const ordered = [users[1], users[2]].sort();
    const query = Object.assign(new LeaderboardQueryDto(), {
      limit: 1,
      offset: 2,
    });
    const page = await ranking.getTopUsers(query, ordered[1]);
    expect(page.myRank).toBe(3);
    expect(page.previousScore).toBe(1);
    expect(page.items[0].userId).toBe(ordered[1]);
  });

  it('учитывает неоценённые фильмы зрителя и считает коллекцию по всей выборке', async () => {
    const query = Object.assign(new LeaderboardTopMoviesQueryDto(), {
      personalRateMax: 0,
      limit: 1,
      sortBy: LeaderboardMovieSortBy.TITLE,
      sortOrder: LeaderboardMovieSortOrder.ASC,
    });
    const [mine, other, empty] = await Promise.all(
      users.map((id) => ranking.getTopMovies(query, id)),
    );
    expect(mine).toMatchObject({ total: 3, collectionCount: 2 });
    expect(mine.items[0]).toMatchObject({
      movieId: movies[1],
      inCollection: true,
      ratingsCount: 0,
      avgPersonalRate: null,
    });
    expect(other.collectionCount).toBe(1);
    expect(other.items[0].inCollection).toBe(false);
    expect(empty.collectionCount).toBe(0);
    await collection.create(users[2], { movieId: movies[1] });
    expect((await ranking.getTopMovies(query, users[2])).collectionCount).toBe(
      1,
    );
  });

  it('даёт размер первой страницы без дублей участников и ограничивает число карточек', async () => {
    expect(await ranking.firstPageSizes()).toEqual({
      users: 2,
      movies: 4,
      hasMore: false,
    });
    await database.prisma.movie.createMany({
      data: Array.from({ length: 20 }, (_, i) => ({
        title: `Дополнительный фильм ${i}`,
        description: 'QA',
        genres: [],
        countryCodes: [],
      })),
    });
    await collection.create(users[2], { movieId: movies[1] });
    expect(await ranking.firstPageSizes()).toEqual({
      users: 3,
      movies: 20,
      hasMore: true,
    });
  });

  it('сохраняет различие отсутствия оценки и нуля при фильтрации среднего', async () => {
    const rated = await ranking.getTopMovies(
      Object.assign(new LeaderboardTopMoviesQueryDto(), {
        personalRateMin: 7,
        personalRateMax: 7,
      }),
    );
    expect(rated.items.map((row) => row.movieId)).toEqual([movies[0]]);
    expect(rated.items[0]).toMatchObject({
      avgPersonalRate: 7,
      ratingsCount: 2,
    });
    const unrated = await ranking.getTopMovies(
      Object.assign(new LeaderboardTopMoviesQueryDto(), {
        personalRateMin: 0,
        personalRateMax: 0,
      }),
    );
    expect(unrated.total).toBe(3);
    expect(
      unrated.items.every(
        (row) => row.avgPersonalRate === null && row.ratingsCount === 0,
      ),
    ).toBe(true);
  });
  it('фильтрует страны и жанры до вычисления total и учитывает пустую последнюю страницу', async () => {
    const result = await ranking.getTopMovies(
      Object.assign(new LeaderboardTopMoviesQueryDto(), {
        genres: ['COMEDY'],
        countryCodes: ['US'],
        limit: 1,
        offset: 20,
        sortBy: LeaderboardMovieSortBy.TITLE,
        sortOrder: LeaderboardMovieSortOrder.ASC,
      }),
    );
    expect(result.total).toBe(2);
    expect(result.items).toEqual([]);
  });
  it('обновляет кэш сразу после добавления, смены статуса, оценки и удаления', async () => {
    const query = new LeaderboardQueryDto();
    await ranking.getTopUsers(query);
    const movieQuery = new LeaderboardTopMoviesQueryDto();
    await ranking.getTopMovies(movieQuery);
    await collection.create(users[2], { movieId: movies[0] });
    expect((await ranking.getTopUsers(query)).total).toBe(3);
    await collection.update(users[0], movies[3], { watchStatus: 'DROPPED' });
    expect(
      (await ranking.getTopUsers(query)).items.find(
        (row) => row.userId === users[0],
      )?.totalScore,
    ).toBe(2);
    await collection.rate(users[0], movies[0], { personalRate: 10 });
    expect(
      (await ranking.getTopMovies(movieQuery)).items.find(
        (row) => row.movieId === movies[0],
      )?.avgPersonalRate,
    ).toBe(8);
    await collection.delete(users[2], movies[0]);
    expect((await ranking.getTopUsers(query)).total).toBe(2);
  });
  it('сохраняет русскую сортировку, привязку актёров, даты и mapped-жанр Sci_fi', async () => {
    const actor = await database.prisma.actor.create({ data: { name: 'QA' } });
    await database.prisma.movie.update({
      where: { id: movies[0] },
      data: {
        title: 'Ёлки',
        genres: ['Sci_fi'],
        publishDate: new Date('2026-01-01'),
        actors: { connect: { id: actor.id } },
      },
    });
    const result = await ranking.getTopMovies(
      Object.assign(new LeaderboardTopMoviesQueryDto(), {
        genres: ['Sci_fi'],
        actorIds: [actor.id],
        publishDateFrom: '2026-01-01',
        publishDateTo: '2026-01-01',
      }),
    );
    expect(result.total).toBe(1);
    expect(result.items[0]).toMatchObject({
      movieId: movies[0],
      publishDate: '2026-01-01T00:00:00.000Z',
    });
    const sorted = await ranking.getTopMovies(
      Object.assign(new LeaderboardTopMoviesQueryDto(), {
        sortBy: 'title',
        sortOrder: 'asc',
      }),
    );
    expect(sorted.items.map((row) => row.title)).toEqual([
      'Ёлки',
      'Тайтл 1',
      'Тайтл 2',
      'Тайтл 3',
    ]);
  });
  it('ограничивает подсказки и определяет коллекцию по авторизованному пользователю', async () => {
    const service = new MovieService(
      database.prisma as PrismaService,
      collection,
      {} as never,
    );
    const result = await service.suggestions(users[1], 'Тайтл', 2);
    expect(result).toHaveLength(2);
    expect(result.map((row) => [row.id, row.inCollection])).toEqual([
      [movies[0], true],
      [movies[1], false],
    ]);
    expect(
      result.every((row) => !('userMovies' in row) && !('description' in row)),
    ).toBe(true);
    expect(await service.suggestions(users[0], "' OR 1=1 --", 10)).toEqual([]);
  });
});
