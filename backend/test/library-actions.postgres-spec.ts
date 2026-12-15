import { featuresDatabase } from './features-database';
import MovieService from '../src/movie/movie.service';
import { UserMovieService } from '../src/user-movie/user-movie.service';
import type { PrismaService } from '../src/prisma/prisma.service';
import { WatchStatus } from '../src/generated/prisma/enums';

it('отмечает только собственные фильмы и исключает их до подсчёта и ограничения страницы', async () => {
  const db = await featuresDatabase();
  try {
    const prisma = db.prisma as PrismaService;
    const library = new UserMovieService(prisma);
    const movies = new MovieService(prisma, library, {} as never);
    const [me, friend] = await Promise.all(
      ['me', 'friend'].map((name) =>
        db.prisma.user.create({
          data: {
            fullName: name,
            email: name + '@example.test',
            password: 'unused',
          },
        }),
      ),
    );
    const [series, other, missing] = await Promise.all(
      ['Дом', 'Лес', 'Свет'].map((title, i) =>
        db.prisma.movie.create({
          data: {
            title,
            description: title,
            isSerial: true,
            seasonCount: 1,
            episodeCount: 8,
            createdAt: new Date(2026, 1, 3 - i),
          },
        }),
      ),
    );
    const entry = await db.prisma.userMovie.create({
      data: {
        userId: me.id,
        movieId: series.id,
        currentSeason: 1,
        currentEpisode: 7,
        watchStatus: WatchStatus.WATCHING,
      },
    });
    await db.prisma.userMovie.createMany({
      data: [
        { userId: me.id, movieId: other.id },
        { userId: friend.id, movieId: missing.id },
      ],
    });
    const page = await movies.findPage({}, undefined, 20, 0, { userId: me.id });
    expect(page.items.map((row) => row.inCollection)).toEqual([
      true,
      true,
      false,
    ]);
    expect(page.items[0]).not.toHaveProperty('userMovies');
    expect(page.missingTotal).toBe(1);
    const filtered = await movies.findPage({}, undefined, 1, 0, {
      userId: me.id,
      missingOnly: true,
    });
    expect(filtered.total).toBe(1);
    expect(filtered.items[0].id).toBe(missing.id);
    expect(
      (
        await movies.findPage({}, undefined, 20, 0, {
          userId: friend.id,
          missingOnly: true,
        })
      ).total,
    ).toBe(2);

    const list = await db.prisma.userList.create({
      data: {
        userId: me.id,
        name: 'Моё',
        nameNormalized: 'моё',
        items: { create: { movieId: series.id } },
      },
    });
    const choices = await library.pageByUser(me.id, {
      excludeListId: list.id,
      limit: 1,
      offset: 0,
    });
    expect(choices.total).toBe(1);
    expect(choices.items[0].movieId).toBe(other.id);

    const completed = await library.update(me.id, series.id, {
      currentSeason: 1,
      currentEpisode: 8,
      expectedUpdatedAt: entry.updatedAt,
    });
    expect(completed.watchStatus).toBe(WatchStatus.COMPLETED);
    expect(completed.completedAt).toBeInstanceOf(Date);
    await expect(
      library.update(me.id, series.id, {
        currentEpisode: 7,
        expectedUpdatedAt: entry.updatedAt,
      }),
    ).rejects.toMatchObject({ status: 409 });
    const undone = await library.update(me.id, series.id, {
      watchStatus: WatchStatus.WATCHING,
      currentEpisode: 7,
      expectedUpdatedAt: completed.updatedAt,
    });
    expect(undone).toMatchObject({
      currentEpisode: 7,
      completedAt: null,
      watchStatus: WatchStatus.WATCHING,
    });
    expect(await db.prisma.watchEntry.count()).toBe(0);
  } finally {
    await db.close();
  }
});
