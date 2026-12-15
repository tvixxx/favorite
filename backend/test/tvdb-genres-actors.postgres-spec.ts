import { ActorService } from '../src/actor/actor.service';
import { MediaService } from '../src/media/media.service';
import { featuresDatabase } from './features-database';
import { TvdbImportService } from '../src/tvdb/tvdb-import.service';
import MovieService from '../src/movie/movie.service';
import { UserMovieService } from '../src/user-movie/user-movie.service';
import { ContentKind, Genre } from '../src/generated/prisma/enums';
import type { PrismaService } from '../src/prisma/prisma.service';
import type { TvdbProvider } from '../src/tvdb/tvdb-provider';
import type { TvdbPreview } from '../src/tvdb/tvdb.types';

it('сохраняет правки имени и загруженное фото с фильмом, без дублей и записи при отказе', async () => {
  const db = await featuresDatabase();
  try {
    const prisma = db.prisma as PrismaService;
    const owner = await db.prisma.user.create({
      data: {
        email: 'cast-edit@example.test',
        fullName: 'Автор',
        password: 'unused',
      },
    });
    const other = await db.prisma.user.create({
      data: {
        email: 'cast-other@example.test',
        fullName: 'Другой',
        password: 'unused',
      },
    });
    const saved = await db.prisma.actor.create({
      data: { name: 'Jason Statham', tvdbId: 327534, createdById: owner.id },
    });
    const file = await db.prisma.mediaAsset.create({
      data: {
        purpose: 'ACTOR_PHOTO',
        status: 'READY',
        ownerId: owner.id,
        mainKey: 'actor.webp',
        thumbnailKey: 'thumb.webp',
        byteSize: 203,
        expiresAt: new Date(Date.now() + 3600000),
      },
    });
    const collection = new UserMovieService(prisma);
    const media = new MediaService(
      prisma,
      { publicUrl: (key: string) => 'https://example.test/' + key } as never,
      {} as never,
    );
    const actors = new ActorService(prisma, media);
    const movies = new MovieService(prisma, collection, media);
    const preview: TvdbPreview = {
      id: '1234',
      title: 'Пример',
      titleEn: null,
      originalTitle: 'Example',
      descriptionLanguage: 'ru',
      countryCodes: ['US'],
      type: 'movie',
      aliases: [],
      genres: [Genre.DRAMA],
      contentKind: ContentKind.GENERAL,
      description: 'Описание фильма',
      year: 2021,
      isSerial: false,
      seasonCount: null,
      episodeCount: null,
      unmappedGenres: [],
      posterUrl: null,
      actors: [
        { id: '327534', name: 'Jason Statham' },
        { id: '12', name: 'Hugh Grant' },
      ],
    };
    const provider = {
      assertAvailable() {},
      preview: () => Promise.resolve(preview),
    } as unknown as TvdbProvider;
    const service = new TvdbImportService(
      provider,
      prisma,
      movies,
      collection,
      actors,
    );
    const edit = {
      personId: '327534',
      name: 'Джейсон Стэйтем',
      imageAssetId: file.id,
    };
    const input = { id: '1234', type: 'movie' as const, actorEdits: [edit] };
    expect(
      (await service.preview('movie', '1234', other)).actors[0].canEdit,
    ).toBe(false);
    await expect(service.importMovie(input, other)).rejects.toMatchObject({
      status: 403,
    });
    await expect(
      service.importMovie(
        { ...input, actorLimit: 1, actorEdits: [{ ...edit, personId: '12' }] },
        owner,
      ),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      service.importMovie({ ...input, actorEdits: [edit, edit] }, owner),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      service.importMovie(
        {
          ...input,
          actorEdits: [edit, { personId: '12', imageAssetId: file.id }],
        },
        owner,
      ),
    ).rejects.toMatchObject({ status: 409 });
    expect(await db.prisma.movie.count()).toBe(0);
    expect(
      (await db.prisma.actor.findUniqueOrThrow({ where: { id: saved.id } }))
        .name,
    ).toBe('Jason Statham');
    expect(
      (await db.prisma.mediaAsset.findUniqueOrThrow({ where: { id: file.id } }))
        .claimedAt,
    ).toBeNull();
    const manual = await db.prisma.actor.create({
      data: { name: 'Хью Грант', createdById: owner.id },
    });
    const grant = { personId: '12', name: manual.name };
    const link = { personId: '12', actorId: manual.id };
    expect(
      (await service.preview('movie', '1234', owner)).actorMatches,
    ).toEqual([]);
    expect(await service.matchActorName(grant, owner)).toEqual([
      { ...link, name: manual.name, movies: [] },
    ]);
    expect(await service.matchActorName(grant, other)).toEqual([]);
    await expect(
      service.importMovie({ ...input, actorLinks: [link] }, owner),
    ).rejects.toMatchObject({ status: 409 });
    await service.importMovie(
      { ...input, actorEdits: [edit, grant], actorLinks: [link] },
      owner,
    );
    expect(
      await db.prisma.actor.findUniqueOrThrow({ where: { id: manual.id } }),
    ).toMatchObject({
      name: manual.name,
      originalName: 'Hugh Grant',
      tvdbId: 12,
    });
    const updated = await db.prisma.actor.findUniqueOrThrow({
      where: { id: saved.id },
    });
    expect(updated).toMatchObject({
      name: 'Джейсон Стэйтем',
      originalName: 'Jason Statham',
      imageAssetId: file.id,
    });
    for (const q of ['Jason Statham', 'Джейсон Стэйтем']) {
      const result = await actors.findMany({ q, limit: 10, offset: 0 });
      expect(result.items.map((a) => a.id)).toEqual([saved.id]);
    }
    expect(await db.prisma.actor.count()).toBe(2);
  } finally {
    await db.close();
  }
});

it('предлагает перевод старой записи владельцу, не переименовывает её и сохраняет ручную правку при импорте', async () => {
  const db = await featuresDatabase();
  try {
    const owner = await db.prisma.user.create({
      data: {
        email: 'actors-owner@example.test',
        fullName: 'Владелец',
        password: 'unused',
      },
    });
    const prisma = db.prisma as PrismaService;
    const collection = new UserMovieService(prisma);
    const movies = new MovieService(prisma, collection, {
      select: () => Promise.resolve({ url: null }),
    } as never);
    const manual = await db.prisma.actor.create({
      data: { name: 'Кевин Костнер', createdById: owner.id },
    });
    const actor = await db.prisma.actor.create({
      data: { tvdbId: 123, name: 'Asami Seto', createdById: owner.id },
    });
    const preview: TvdbPreview = {
      titleEn: null,
      originalTitle: 'Example',
      descriptionLanguage: 'ru',
      year: 2020,
      posterUrl: null,
      unmappedGenres: [],
      episodeCount: null,
      seasonCount: null,
      id: '621',
      type: 'movie',
      title: 'Пример',
      description: 'Описание фильма',
      isSerial: false,
      aliases: [],
      countryCodes: ['JP'],
      genres: [Genre.DRAMA],
      contentKind: ContentKind.GENERAL,
      actors: [
        { id: '234', name: 'Kevin Costner' },
        {
          id: '123',
          name: 'Асами Сэто',
          originalName: 'Asami Seto',
          nameAliases: ['Асами Сето'],
        },
      ],
    };
    const provider = {
      assertAvailable() {},
      preview: () => Promise.resolve(preview),
      localizeActors: () => Promise.resolve([preview.actors[1]]),
    } as unknown as TvdbProvider;
    const service = new TvdbImportService(
      provider,
      prisma,
      movies,
      collection,
      new ActorService(prisma, {} as never),
    );
    await expect(
      service.suggestActorName(actor.id, { ...owner, id: 'other' }),
    ).rejects.toMatchObject({ status: 403 });
    expect(await service.suggestActorName(actor.id, owner)).toEqual({
      name: 'Асами Сэто',
    });
    expect(
      (await prisma.actor.findUniqueOrThrow({ where: { id: actor.id } })).name,
    ).toBe('Asami Seto');
    await prisma.actor.update({
      where: { id: actor.id },
      data: { name: 'Асами Сето', originalName: 'Asami Seto' },
    });
    const view = await service.preview('movie', '621', owner);
    expect(view.actors[1].name).toBe('Асами Сето');
    expect(view.actorMatches).toEqual([
      {
        personId: '234',
        actorId: manual.id,
        name: 'Кевин Костнер',
        movies: [],
      },
    ]);
    expect(
      (await prisma.actor.findUniqueOrThrow({ where: { id: manual.id } }))
        .tvdbId,
    ).toBeNull();
    const link = { personId: '234', actorId: manual.id };
    await expect(
      service.importMovie(
        { type: 'movie', id: '621', actorLinks: [link] },
        { ...owner, id: 'another' },
      ),
    ).rejects.toMatchObject({ status: 409 });
    const imported = await service.importMovie(
      { type: 'movie', id: '621', actorLinks: [link] },
      owner,
    );
    const saved = await prisma.movie.findUniqueOrThrow({
      where: { id: imported.movieId },
      include: { actors: true },
    });
    expect(saved.actors).toHaveLength(2);
    expect(saved.actors.find((a) => a.id === actor.id)).toMatchObject({
      id: actor.id,
      name: 'Асами Сето',
      originalName: 'Asami Seto',
    });
    expect(saved.actors.find((a) => a.id === manual.id)).toMatchObject({
      tvdbId: 234,
      name: 'Кевин Костнер',
      originalName: 'Kevin Costner',
    });
    expect(await prisma.actor.count()).toBe(2);
  } finally {
    await db.close();
  }
});

it('сохраняет новые жанры и повторно использует актёров между полным и ограниченными составами', async () => {
  const db = await featuresDatabase();
  try {
    const user = await db.prisma.user.create({
      data: {
        email: 'genres-actors@example.test',
        fullName: 'Проверка',
        password: 'qa-only',
      },
    });
    const prisma = db.prisma as PrismaService;
    const collection = new UserMovieService(prisma);
    const movies = new MovieService(prisma, collection, {
      select: () => Promise.resolve({ url: null }),
    } as never);
    const source: TvdbPreview = {
      id: '90001',
      type: 'movie',
      title: 'Произведение',
      titleEn: null,
      originalTitle: '',
      aliases: [],
      year: 2020,
      description: 'Описание',
      descriptionLanguage: 'ru',
      countryCodes: ['US'],
      genres: Object.values(Genre),
      unmappedGenres: [],
      contentKind: ContentKind.GENERAL,
      isSerial: false,
      posterUrl: null,
      actors: Array.from({ length: 58 }, (_, i) => ({
        id: String(i + 1),
        name: `Актёр ${i + 1}`,
      })),
      seasonCount: null,
      episodeCount: null,
    };
    const provider = {
      assertAvailable() {},
      preview: (_type: string, id: string) =>
        Promise.resolve({ ...source, id, title: `Произведение ${id}` }),
    } as unknown as TvdbProvider;
    const service = new TvdbImportService(
      provider,
      prisma,
      movies,
      collection,
      new ActorService(prisma, {} as never),
    );
    for (const [id, actorLimit, expectedCount] of [
      ['90001', 58, 58],
      ['90002', undefined, 15],
      ['90003', 25, 25],
    ] as const) {
      const result = await service.importMovie(
        { id, type: 'movie', actorLimit },
        user,
      );
      const movie = await db.prisma.movie.findUniqueOrThrow({
        where: { id: result.movieId },
        include: { actors: true },
      });
      expect(movie.actors).toHaveLength(expectedCount);
      expect(movie.genres).toEqual(Object.values(Genre));
    }
    expect(await db.prisma.actor.count()).toBe(58);
    expect(await db.prisma.userMovie.count()).toBe(3);
  } finally {
    await db.close();
  }
});
