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
  }): Promise<ActorsListResponseDto> {
    const { limit, offset } = params;
    const search = params.q?.trim() ?? '';
    const ruFirst = params.order === 'ru-first';
    // Все написания одного человека дают одну строку до подсчёта и пагинации.
    const [page] = await this.prismaService.$queryRaw<
      Array<{ ids: string[]; total: number }>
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
        WHERE q.literal = '' OR NOT EXISTS (
          SELECT 1 FROM unnest(string_to_array(actor_latin_key(q.literal), ' ')) word
          WHERE strpos(actor_latin_key(key), word) = 0
        )
        GROUP BY a.id
      )
      SELECT count(*)::int AS total, ARRAY(
        SELECT id FROM matches
        ORDER BY priority,
          CASE WHEN ${ruFirst} AND regexp_replace(name, '^[^[:alpha:]]*', '') ~ '^[А-Яа-яЁё]' THEN 0 ELSE 1 END,
          translate(lower(name), 'ё', 'е') COLLATE "C", id
        LIMIT ${limit} OFFSET ${offset}
      ) AS ids FROM matches
    `;
    const actors = page.ids.length
      ? await this.prismaService.actor.findMany({
          where: { id: { in: page.ids } },
          include: {
            movies: {
              select: { title: true },
              orderBy: { id: 'asc' },
              take: 2,
            },
          },
        })
      : [];
    const byId = new Map(actors.map((actor) => [actor.id, actor]));
    return {
      items: page.ids.flatMap((id) => byId.get(id) ?? []),
      total: page.total,
      limit,
      offset,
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
