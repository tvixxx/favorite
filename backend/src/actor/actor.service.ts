import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CreateActorDto } from './dto/create-actor.dto';
import type { ActorsListResponseDto } from './dto/actors-list-response.dto';
import { PrismaService } from '../prisma/prisma.service';
import type { Actor, Prisma } from '../generated/prisma/client';
import { MediaService } from '../media/media.service';
import { lockResource } from '../common/utils/transaction-lock';
import {
  assertCatalogOwner,
  type CatalogUser,
} from '../common/utils/catalog-owner';

@Injectable()
export class ActorService {
  constructor(
    private readonly prismaService: PrismaService,
    private readonly media: MediaService,
  ) {}

  public async findMany(params: {
    q?: string;
    limit: number;
    offset: number;
    order?: 'name' | 'ru-first';
    viewer?: string;
    favoritesOnly?: boolean;
  }): Promise<ActorsListResponseDto> {
    const { limit, offset } = params;
    const search = params.q?.trim() ?? '';
    const viewer = params.viewer;
    const ruFirst = !!viewer || params.order === 'ru-first';
    // Считаем позиции до пагинации. У разных написаний имени одна позиция.
    const [page] = await this.prismaService.$queryRaw<
      Array<{
        ids: string[];
        total: number;
        letters: ActorsListResponseDto['letters'] | null;
      }>
    >`
      WITH query AS (
        SELECT actor_name_key(${search}) AS literal
      ), matches AS (
        SELECT a.id, a.name, min(CASE
          WHEN key = q.literal THEN 0
          WHEN starts_with(key, q.literal) THEN 1
          WHEN strpos(key, q.literal) > 0 THEN 2
          ELSE 3 END) AS priority
        FROM actors a CROSS JOIN query q
        CROSS JOIN LATERAL (
          SELECT actor_name_key(v) AS key
          FROM unnest(array_prepend(a.name, array_prepend(a.original_name, a.name_aliases))) v
          WHERE v IS NOT NULL
        ) names
        WHERE (NOT ${!!(viewer && params.favoritesOnly)} OR EXISTS (
          SELECT FROM favorite_actors f WHERE f.actor_id=a.id AND f.user_id=${viewer ?? ''}
        )) AND (q.literal = '' OR NOT EXISTS (
          SELECT 1 FROM unnest(string_to_array(actor_latin_key(q.literal), ' ')) word
          WHERE strpos(actor_latin_key(key), word) = 0
        ) OR (${!!viewer} AND EXISTS (
          SELECT FROM "_movie_actors" link JOIN movies m ON link."B"=m.id
          WHERE link."A"=a.id AND EXISTS (
            SELECT FROM unnest(array_prepend(m.title,array_prepend(m.title_en,array_prepend(m.original_title,m.title_aliases)))) title
            WHERE strpos(actor_name_key(title),q.literal)>0
          )
        )))
        GROUP BY a.id
      ), ranked AS (
        SELECT id, upper(left(btrim(name), 1)) AS letter,
          (row_number() OVER (ORDER BY priority,
            CASE WHEN ${ruFirst} AND regexp_replace(name, '^[^[:alpha:]]*', '') ~ '^[А-Яа-яЁё]' THEN 0 ELSE 1 END,
            translate(lower(name), 'ё', 'е') COLLATE "C", id
          ) - 1)::int AS pos
        FROM matches
      )
      SELECT count(*)::int AS total, ARRAY(
        SELECT id FROM ranked ORDER BY pos LIMIT ${limit} OFFSET ${offset}
      ) AS ids,
      CASE WHEN ${!!viewer && !search} THEN (
        SELECT json_agg(json_build_object('letter', letter, 'offset', first_pos) ORDER BY first_pos)
        FROM (SELECT letter, min(pos) AS first_pos FROM ranked GROUP BY letter) initials
      ) END AS letters
      FROM matches
    `;
    const actors = page.ids.length
      ? await this.prismaService.actor.findMany({
          where: { id: { in: page.ids } },
          include: {
            _count: viewer
              ? {
                  select: {
                    movies: true,
                    favoritedBy: { where: { userId: viewer } },
                  },
                }
              : false,
            movies: {
              select: { title: true },
              orderBy: { id: 'asc' },
              take: 2,
            },
          },
        })
      : [];
    const byId = new Map(
      actors.map(({ _count, ...actor }) => [
        actor.id,
        viewer && _count
          ? {
              ...actor,
              moviesCount: _count.movies,
              isFavorite: _count.favoritedBy > 0,
            }
          : actor,
      ]),
    );
    return {
      items: page.ids.flatMap((id) => byId.get(id) ?? []),
      ...(page.letters ? { letters: page.letters } : {}),
      total: page.total,
      limit,
      offset,
    };
  }

  public async setFavorite(userId: string, actorId: string, favorite: boolean) {
    if (favorite) {
      try {
        await this.prismaService.favoriteActor.upsert({
          where: { userId_actorId: { userId, actorId } },
          create: { userId, actorId },
          update: {},
        });
      } catch (error) {
        if ((error as { code?: string }).code === 'P2003')
          throw new NotFoundException('Актёр не найден');
        throw error;
      }
    } else
      await this.prismaService.favoriteActor.deleteMany({
        where: { userId, actorId },
      });
    return { isFavorite: favorite };
  }

  public async films(
    userId: string,
    params: {
      q?: string;
      limit: number;
      offset: number;
      favoritesOnly?: boolean;
    },
  ) {
    const { limit, offset, favoritesOnly } = params;
    const search = params.q?.trim() ?? '';
    const [page] = await this.prismaService.$queryRaw<
      Array<{ ids: string[]; total: number }>
    >`
      WITH query AS (SELECT actor_name_key(${search}) AS literal),
      matches AS (
        SELECT m.id, m.created_at FROM movies m CROSS JOIN query q
        WHERE EXISTS (
          SELECT FROM "_movie_actors" link JOIN actors a ON a.id=link."A"
          WHERE link."B"=m.id
            AND (NOT ${!!favoritesOnly} OR EXISTS (
              SELECT FROM favorite_actors f WHERE f.actor_id=a.id AND f.user_id=${userId}
            ))
            AND (q.literal='' OR EXISTS (
              SELECT FROM unnest(array_prepend(m.title,array_prepend(m.title_en,array_prepend(m.original_title,m.title_aliases)))) title
              WHERE strpos(actor_name_key(title),q.literal)>0
            ) OR EXISTS (
              SELECT FROM unnest(array_prepend(a.name,array_prepend(a.original_name,a.name_aliases))) n
              WHERE n IS NOT NULL AND NOT EXISTS (
                SELECT FROM unnest(string_to_array(actor_latin_key(q.literal),' ')) word
                WHERE strpos(actor_latin_key(actor_name_key(n)),word)=0
              )
            ))
        )
      )
      SELECT count(*)::int AS total, ARRAY(
        SELECT id FROM matches ORDER BY created_at DESC,id LIMIT ${limit} OFFSET ${offset}
      ) AS ids FROM matches
    `;
    const items = page.ids.length
      ? await this.prismaService.movie.findMany({
          where: { id: { in: page.ids } },
          orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
          select: {
            id: true,
            title: true,
            publishDate: true,
            isSerial: true,
            contentKind: true,
            countryCodes: true,
            poster: { select: { url: true, thumbnailUrl: true } },
            userMovies: { where: { userId }, select: { id: true } },
            actors: {
              where: favoritesOnly
                ? { favoritedBy: { some: { userId } } }
                : undefined,
              orderBy: [{ name: 'asc' }, { id: 'asc' }],
              include: {
                _count: {
                  select: { movies: true, favoritedBy: { where: { userId } } },
                },
              },
            },
          },
        })
      : [];
    return {
      total: page.total,
      limit,
      offset,
      items: items.map(({ userMovies, actors, ...movie }) => ({
        ...movie,
        inCollection: userMovies.length > 0,
        actors: actors.map(({ _count, ...actor }) => ({
          ...actor,
          moviesCount: _count.movies,
          isFavorite: _count.favoritedBy > 0,
        })),
      })),
    };
  }

  public async findById(id: string) {
    const actor = await this.prismaService.actor.findUnique({
      where: {
        id,
      },
    });

    if (!actor) {
      throw new NotFoundException('Actor not found');
    }

    return actor;
  }

  public async patch(
    id: string,
    dto: Partial<CreateActorDto>,
    user: CatalogUser,
  ): Promise<boolean> {
    const actor = await this.findById(id);

    assertCatalogOwner(actor.createdById, user);

    return this.prismaService.$transaction((tx) =>
      this.patchInTransaction(tx, id, dto, user),
    );
  }

  public async patchInTransaction(
    tx: Prisma.TransactionClient,
    id: string,
    dto: Partial<CreateActorDto>,
    user: CatalogUser,
  ): Promise<boolean> {
    await lockResource(tx, `actor:${id}`);
    const current = await tx.actor.findUnique({ where: { id } });
    if (!current) throw new NotFoundException('Актёр не найден');
    assertCatalogOwner(current.createdById, user);
    const data: Prisma.ActorUpdateInput = {};
    if (dto.name !== undefined && dto.name.trim() !== current.name) {
      data.name = dto.name.trim();
      data.originalName = current.originalName ?? current.name;
      data.nameAliases = [
        ...new Set([current.name, ...current.nameAliases]),
      ].filter((value) => value !== data.name && value !== data.originalName);
    }
    let previousPhoto: string | null = null;
    if (dto.imageAssetId !== undefined || dto.imageUrl !== undefined) {
      const selected = await this.media.select(
        tx,
        { assetId: dto.imageAssetId, url: dto.imageUrl },
        user.id,
        'ACTOR_PHOTO',
        current.imageAssetId,
      );
      data.imageUrl = selected.url;
      data.imageThumbnailUrl = selected.thumbnailUrl;
      data.imageAsset = selected.assetId
        ? { connect: { id: selected.assetId } }
        : { disconnect: true };
      if (current.imageAssetId !== selected.assetId)
        previousPhoto = current.imageAssetId;
    }
    if (Object.keys(data).length)
      await tx.actor.update({ where: { id }, data });
    if (previousPhoto) await this.media.release(tx, previousPhoto);
    return true;
  }

  public async create(
    createActorDto: CreateActorDto,
    user: CatalogUser,
  ): Promise<Actor> {
    const name = createActorDto.name.trim();

    return this.prismaService.$transaction(async (tx) => {
      await lockResource(tx, 'catalog:identity');
      if (!createActorDto.distinct) {
        const matches = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT id FROM actors a
          WHERE EXISTS (
            SELECT 1 FROM unnest(array_prepend(a.name, array_prepend(a.original_name, a.name_aliases))) v
            WHERE actor_name_key(v) = actor_name_key(${name})
          )
          LIMIT 1
        `;
        if (matches.length)
          throw new ConflictException(
            'Выберите актёра из списка или подтвердите, что это другой человек',
          );
      }
      const photo =
        createActorDto.imageUrl || createActorDto.imageAssetId
          ? await this.media.select(
              tx,
              {
                assetId: createActorDto.imageAssetId,
                url: createActorDto.imageUrl,
              },
              user.id,
              'ACTOR_PHOTO',
            )
          : null;

      return tx.actor.create({
        data: {
          name,
          createdById: user.role === 'ADMIN' ? null : user.id,
          imageUrl: photo?.url,
          imageThumbnailUrl: photo?.thumbnailUrl,
          imageAssetId: photo?.assetId,
        },
      });
    });
  }
}
