import { randomUUID } from 'node:crypto';
import { featuresDatabase } from './features-database';
import { CollectionQueryDto } from '../src/user-movie/dto/collection-query.dto';
import { UserMovieService } from '../src/user-movie/user-movie.service';
import { UserListService } from '../src/user-list/user-list.service';
import { ActorService } from '../src/actor/actor.service';
import type { PrismaService } from '../src/prisma/prisma.service';

async function fixture() {
  const db = await featuresDatabase();
  const client = db.prisma;
  const lists = new UserListService(client as PrismaService);
  const actors = new ActorService(client as PrismaService, {} as never);
  const [user, other] = await Promise.all(
    ['Зритель', 'Друг'].map((fullName) =>
      client.user.create({
        data: {
          fullName,
          email: randomUUID() + '@example.test',
          password: randomUUID(),
        },
      }),
    ),
  );
  const actor = await client.actor.create({
    data: { name: 'Райан Гослинг', originalName: 'Ryan Gosling' },
  });
  const works = await Promise.all(
    Array.from({ length: 5 }, (_, i) =>
      client.movie.create({
        data: {
          title: 'Кино ' + i,
          description: 'Описание',
          actors: { connect: { id: actor.id } },
          poster: {
            create: {
              url: 'https://example.test/cover' + i,
              thumbnailUrl: 'https://example.test/small' + i,
            },
          },
        },
      }),
    ),
  );
  await client.userMovie.createMany({
    data: works.slice(0, 4).map((m) => ({ userId: user.id, movieId: m.id })),
  });
  return {
    db,
    client,
    lists,
    actors,
    actor,
    works,
    owner: user.id,
    stranger: other.id,
  };
}

describe('Медиатека с реальными связями', () => {
  let t: Awaited<ReturnType<typeof fixture>>;
  beforeEach(async () => {
    t = await fixture();
  });
  afterEach(async () => {
    await t?.db.close();
  });
  it('считает шесть показателей одним запросом с изоляцией зрителей и нулями для пустой коллекции', async () => {
    const { client, owner, stranger, works, db } = t;
    const service = new UserMovieService(client as PrismaService);
    await client.movie.update({
      where: { id: works[0].id },
      data: { isSerial: true },
    });
    await client.userMovie.updateMany({
      where: { userId: owner, movieId: works[0].id },
      data: { isFavorite: true, watchStatus: 'WATCHING' },
    });
    await client.userMovie.updateMany({
      where: { userId: owner, movieId: works[1].id },
      data: { isFavorite: true, watchStatus: 'COMPLETED' },
    });
    await client.userMovie.updateMany({
      where: { userId: owner, movieId: works[2].id },
      data: { seeLater: true },
    });
    await client.userMovie.updateMany({
      where: { userId: owner, movieId: works[3].id },
      data: { watchStatus: 'DROPPED' },
    });
    expect(await service.getUserStats(stranger)).toEqual({
      totalMovies: 0,
      totalFavorites: 0,
      totalWatching: 0,
      totalCompleted: 0,
      totalSeeLater: 0,
      totalSerials: 0,
    });
    await client.userMovie.create({
      data: { userId: stranger, movieId: works[0].id, seeLater: true },
    });
    const start = db.queryDurations.length;
    expect(await service.getUserStats(owner)).toEqual({
      totalMovies: 4,
      totalFavorites: 2,
      totalWatching: 1,
      totalCompleted: 1,
      totalSeeLater: 1,
      totalSerials: 1,
    });
    expect(db.queryDurations.length - start).toBe(1);
  });

  it('возвращает только число открытых отзывов вместе со средней и не раскрывает скрытые записи', async () => {
    const { client, owner, stranger, works, db } = t;
    const service = new UserMovieService(client as PrismaService);
    await client.review.createMany({
      data: [
        { userId: owner, movieId: works[0].id, text: 'Видно', rate: 8 },
        {
          userId: stranger,
          movieId: works[0].id,
          text: 'Скрыто',
          rate: 2,
          hiddenAt: new Date(),
        },
      ],
    });
    const before = db.queryDurations.length;
    const detail = await service.findByUserAndMovie(owner, works[0].id, true);
    expect(detail).toMatchObject({
      movie: { averageRating: 8, _count: { reviews: 1, actors: 1 } },
    });
    expect(db.queryDurations.length - before).toBeLessThanOrEqual(6);
    expect(detail).not.toHaveProperty('movie.reviews');
  });
  it('для карточек сокращает только служебные поля и сохраняет старый ответ по умолчанию', async () => {
    const { client, owner, works, actor } = t;
    await client.actor.update({
      where: { id: actor.id },
      data: { nameAliases: ['Второе имя'] },
    });
    const service = new UserMovieService(client as PrismaService);
    const all = await service.pageByUser(owner, new CollectionQueryDto());
    const cards = await service.pageByUser(
      owner,
      Object.assign(new CollectionQueryDto(), { view: 'cards' }),
    );
    expect(cards.total).toBe(all.total);
    expect(cards.items.map((row) => row.movieId)).toEqual(
      all.items.map((row) => row.movieId),
    );
    expect(all.items[0]).toHaveProperty('movie.actors.0.nameAliases');
    expect(cards.items[0]).not.toHaveProperty('movie.actors.0.nameAliases');
    expect(cards.items[0]).not.toHaveProperty('movie.titleNormalized');
    expect(
      cards.items.find((row) => row.movieId === works[0].id),
    ).toMatchObject({
      movie: {
        title: works[0].title,
        description: 'Описание',
        actors: [{ id: actor.id, name: actor.name }],
        poster: {
          url: 'https://example.test/cover0',
          thumbnailUrl: 'https://example.test/small0',
        },
      },
    });
    expect(JSON.stringify(cards).length).toBeLessThan(
      JSON.stringify(all).length,
    );
  });
  it('проверяет вхождение по всему списку, но отдаёт только три обложки и не смешивает владельцев', async () => {
    const { works, owner, stranger, lists, db, client } = t;
    const collection = await lists.create(owner, { name: 'Вечер' });
    await lists.create(stranger, { name: 'Чужое' });
    await client.userListItem.createMany({
      data: works.slice(0, 4).map((w, i) => ({
        movieId: w.id,
        listId: collection.id,
        addedAt: new Date(2026, 1, i + 1),
      })),
    });
    await client.userList.createMany({
      data: Array.from({ length: 29 }, (_, i) => ({
        userId: owner,
        name: 'Другой ' + i,
        nameNormalized: 'другой ' + i,
      })),
    });
    const start = db.queryDurations.length;
    const result = await lists.findAllByUser(owner, works[0].id);
    expect(db.queryDurations.length - start).toBeLessThanOrEqual(6);
    expect(result).toHaveLength(30);
    expect(result.filter((l) => l.containsMovie)).toHaveLength(1);
    const found = result.find((l) => l.id === collection.id)!;
    expect(found).toMatchObject({ containsMovie: true, _count: { items: 4 } });
    expect(found.covers.map((c) => c.id)).toEqual([
      works[3].id,
      works[2].id,
      works[1].id,
    ]);
    expect(found.covers[0].poster?.thumbnailUrl).toContain('small3');
    expect(found.covers[0]).not.toHaveProperty('description');
    expect(found).not.toHaveProperty('items');
    const matches = await lists.findAllByUser(owner, undefined, 'кино 0');
    expect(matches.map((row) => row.id)).toEqual([collection.id]);
  });
  it('создаёт список сразу с фильмом и не оставляет пустую запись при отсутствии фильма в коллекции', async () => {
    const { lists, owner, works, client } = t;
    const a = await lists.create(owner, { name: 'Кино', movieId: works[0].id });
    expect(a._count.items).toBe(1);
    await expect(
      lists.create(owner, { name: 'Без фильма', movieId: works[4].id }),
    ).rejects.toMatchObject({ status: 404 });
    expect(await client.userList.count()).toBe(1);
  });
  it('отклоняет чужую подборку целиком и возвращает для отмены только новые вхождения', async () => {
    const { lists, owner, stranger, works, client } = t;
    const movieId = works[0].id;
    const a = await lists.create(owner, { name: 'Первый', movieId });
    const b = await lists.create(owner, { name: 'Второй' });
    const foreign = await lists.create(stranger, { name: 'Другой' });
    await expect(
      lists.setMembership(owner, {
        movieId,
        listIds: [b.id, foreign.id],
        include: true,
      }),
    ).rejects.toMatchObject({ status: 404 });
    expect(await client.userListItem.count()).toBe(1);
    const ids = await lists.setMembership(owner, {
      movieId,
      listIds: [a.id, b.id],
      include: true,
    });
    expect(ids).toEqual([b.id]);
    await lists.setMembership(owner, { movieId, listIds: ids, include: false });
    expect((await lists.findById(owner, a.id)).items).toHaveLength(1);
    expect((await lists.findById(owner, b.id)).items).toHaveLength(0);
    await expect(
      lists.setMembership(owner, {
        movieId: works[4].id,
        listIds: [a.id],
        include: true,
      }),
    ).rejects.toMatchObject({ status: 404 });
  });
  it('указывает первую позицию каждой буквы во всём справочнике с учётом личного фильтра', async () => {
    const { actors, client, owner, actor } = t;
    await client.actor.createMany({
      data: ['Alex', 'Алиса', 'Андрей', 'Яна'].map((name) => ({ name })),
    });
    const params = { viewer: owner, limit: 2, offset: 2 };
    const page = await actors.findMany(params);
    expect(page.items.map(({ name }) => name)).toEqual([
      'Райан Гослинг',
      'Яна',
    ]);
    expect(page).toMatchObject({
      letters: [
        { letter: 'А', offset: 0 },
        { letter: 'Р', offset: 2 },
        { letter: 'Я', offset: 3 },
        { letter: 'A', offset: 4 },
      ],
    });
    await actors.setFavorite(owner, actor.id, true);
    expect(
      await actors.findMany({ ...params, offset: 0, favoritesOnly: true }),
    ).toMatchObject({
      letters: [{ letter: 'Р', offset: 0 }],
    });
    expect(await actors.findMany({ limit: 2, offset: 0 })).not.toHaveProperty(
      'letters',
    );
    expect(await actors.findMany({ ...params, q: 'Ryan' })).not.toHaveProperty(
      'letters',
    );
  });

  it('разделяет избранных актёров по пользователям и поддерживает оба вида выдачи', async () => {
    const { actors, actor, owner, stranger } = t;
    const params = { q: 'Gosling', limit: 2, offset: 0, favoritesOnly: true };
    await actors.setFavorite(owner, actor.id, true);
    await actors.setFavorite(owner, actor.id, true);
    const page = await actors.findMany({ ...params, viewer: owner });
    expect(page.items[0]).toMatchObject({
      id: actor.id,
      isFavorite: true,
      moviesCount: 5,
    });
    expect((await actors.findMany({ ...params, viewer: stranger })).total).toBe(
      0,
    );
    expect(
      (
        await actors.findMany({
          ...params,
          favoritesOnly: false,
          q: 'Кино 3',
          viewer: owner,
        })
      ).total,
    ).toBe(1);
    const films = await actors.films(owner, params);
    expect(films.total).toBe(5);
    expect(films.items).toHaveLength(2);
    expect(films.items[0].actors[0]).toMatchObject({
      id: actor.id,
      isFavorite: true,
    });
    expect((await actors.films(owner, { ...params, q: 'Кино 3' })).total).toBe(
      1,
    );
    expect((await actors.films(stranger, params)).total).toBe(0);
    await actors.setFavorite(owner, actor.id, false);
    expect((await actors.films(owner, params)).total).toBe(0);
    expect(
      (await actors.findMany({ limit: 5, offset: 0 })).items[0],
    ).not.toHaveProperty('isFavorite');
  });
});
