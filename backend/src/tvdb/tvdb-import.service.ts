import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ActorService } from '../actor/actor.service';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import {
  assertCatalogOwner,
  type CatalogUser,
} from '../common/utils/catalog-owner';
import MovieService from '../movie/movie.service';
import { UserMovieService } from '../user-movie/user-movie.service';
import { PrismaService } from '../prisma/prisma.service';
import { TvdbProvider } from './tvdb-provider';
import type { TvdbActorMatchDto, TvdbImportDto } from './tvdb.dto';
import { linkSelectedActors, previewActorMatches } from './tvdb-actor-links';
import { CreateMovieRequest } from '../movie/dto/create-movie.dto';
import { WatchStatus } from '../generated/prisma/enums';
import { normalizeMovieTitle } from '../common/utils/normalize-movie-title';
import { invalidateDataCache } from '../common/utils/data-revision';
import { lockResource } from '../common/utils/transaction-lock';
import type { TvdbPreview, TvdbType } from './tvdb.types';
import {
  MIN_MEDIA_YEAR,
  maxMediaYear,
} from '../common/validation/media-numbers';

@Injectable()
export class TvdbImportService {
  constructor(
    private readonly provider: TvdbProvider,
    private readonly prisma: PrismaService,
    private readonly movies: MovieService,
    private readonly collection: UserMovieService,
    private readonly actorService: ActorService,
  ) {}
  public async search(
    query: string,
    type: TvdbType | undefined,
    year: number | undefined,
    user: CatalogUser,
  ) {
    const candidates = await this.provider.search(query, type, year);
    if (!candidates.length) return [];
    const local = await this.prisma.movie.findMany({
      where: {
        OR: candidates.map((c) => ({ tvdbType: c.type, tvdbId: Number(c.id) })),
      },
      select: {
        id: true,
        tvdbType: true,
        tvdbId: true,
        userMovies: {
          where: { userId: user.id },
          select: { id: true },
          take: 1,
        },
      },
    });
    return candidates.map((c) => {
      const stored = local.find(
        (m) => m.tvdbType === c.type && String(m.tvdbId) === c.id,
      );
      return {
        ...c,
        localMovieId: stored?.id ?? null,
        inCollection: Boolean(stored?.userMovies.length),
      };
    });
  }
  public matchActorName(query: TvdbActorMatchDto, user: CatalogUser) {
    this.provider.assertAvailable();
    return previewActorMatches(
      this.prisma,
      [{ id: query.personId, name: query.name }],
      user,
    );
  }
  public async suggestActorName(
    id: string,
    user: CatalogUser,
  ): Promise<{ name: string | null }> {
    const actor = await this.prisma.actor.findUnique({
      where: { id },
      select: {
        name: true,
        originalName: true,
        tvdbId: true,
        createdById: true,
      },
    });
    if (!actor) throw new NotFoundException('Актёр не найден');
    assertCatalogOwner(actor.createdById, user);
    if (!actor.tvdbId) return { name: null };
    this.provider.assertAvailable();
    const [person] = await this.provider.localizeActors([
      { id: String(actor.tvdbId), name: actor.originalName ?? actor.name },
    ]);
    return { name: person.originalName ? person.name : null };
  }

  public async preview(
    type: TvdbType,
    id: string,
    user: CatalogUser,
    actorLimit = 15,
  ) {
    this.provider.assertAvailable();
    const preview = await this.provider.preview(type, id, actorLimit);
    const localMatches = await this.movies.titleCandidates(
      preview.title || preview.titleEn || preview.originalTitle,
    );
    const bound = await this.prisma.movie.findFirst({
      where: { tvdbType: type, tvdbId: Number(id) },
      select: { id: true },
    });
    const inCollection = bound
      ? Boolean(
          await this.prisma.userMovie.findUnique({
            where: { userId_movieId: { userId: user.id, movieId: bound.id } },
            select: { id: true },
          }),
        )
      : false;
    const names = await this.prisma.actor.findMany({
      where: {
        tvdbId: { in: preview.actors.map((actor) => Number(actor.id)) },
      },
      select: {
        tvdbId: true,
        name: true,
        originalName: true,
        createdById: true,
        imageUrl: true,
        imageThumbnailUrl: true,
        imageAssetId: true,
      },
    });
    const byId = new Map(names.map((row) => [row.tvdbId, row]));
    const actors = preview.actors.map((actor) => {
      const saved = byId.get(Number(actor.id));
      const original = actor.originalName ?? actor.name;
      if (!saved) return { ...actor, canEdit: true };
      const useSaved = !!saved.originalName || saved.name !== original;
      const name = useSaved ? saved.name : actor.name;
      const originalName = saved.originalName ?? original;
      return {
        ...actor,
        name,
        originalName: originalName === name ? undefined : originalName,
        isLinked: true,
        canEdit: user.role === 'ADMIN' || saved.createdById === user.id,
        imageUrl: saved.imageUrl,
        imageThumbnailUrl: saved.imageThumbnailUrl,
        imageAssetId: saved.imageAssetId,
      };
    });
    return {
      ...preview,
      actors,
      actorMatches: bound
        ? []
        : await previewActorMatches(this.prisma, actors, user),
      localMatches,
      localMovieId: bound?.id ?? null,
      inCollection,
    };
  }
  private validateProgress(
    preview: Pick<TvdbPreview, 'isSerial' | 'seasonCount' | 'episodeCount'>,
    input: TvdbImportDto,
  ): void {
    const progress = input.collection;
    if (
      (progress?.watchStatus ?? WatchStatus.NOT_STARTED) ===
        WatchStatus.NOT_STARTED &&
      ((progress?.currentEpisode ?? 0) > 0 ||
        (progress?.currentSeason ?? 0) > 0)
    )
      throw new BadRequestException(
        'Выберите статус просмотра для указанного прогресса',
      );
    for (const [value, cap] of [
      [progress?.currentSeason, preview.seasonCount],
      [progress?.currentEpisode, preview.episodeCount],
    ] as const) {
      if (
        value !== undefined &&
        ((!preview.isSerial && value > 0) || (cap !== null && value > cap))
      )
        throw new BadRequestException('Недопустимый прогресс просмотра');
    }
  }
  public async importMovie(
    input: TvdbImportDto,
    user: CatalogUser,
  ): Promise<{ movieId: string; alreadyInCollection: boolean }> {
    this.provider.assertAvailable();
    const bound = await this.prisma.movie.findFirst({
      where: { tvdbType: input.type, tvdbId: Number(input.id) },
    });
    const existingId = input.existingMovieId ?? bound?.id;
    const preview = existingId
      ? null
      : await this.provider.preview(input.type, input.id, input.actorLimit);
    const dto = preview
      ? plainToInstance(CreateMovieRequest, {
          title: (input.title ?? preview.title).trim(),
          description: (input.description ?? preview.description).trim(),
          countryCodes: input.countryCodes ?? preview.countryCodes,
          genres: input.genres ?? preview.genres,
          contentKind: input.contentKind ?? preview.contentKind,
          distinctReason: input.distinctReason,
          isSerial: preview.isSerial,
          publishDate: preview.year
            ? `${preview.year}-01-01T00:00:00.000Z`
            : null,
          actorIds: [],
          imageUrl: preview.posterUrl ?? undefined,
          seasonCount: preview.seasonCount ?? undefined,
          episodeCount: preview.episodeCount ?? undefined,
        })
      : null;
    if (dto) {
      const errors = validateSync(dto);
      if (errors.length) {
        const field = errors.find((error) =>
          ['publishDate', 'seasonCount', 'episodeCount'].includes(
            error.property,
          ),
        )?.property;
        throw new BadRequestException(
          field === 'publishDate'
            ? `Год выхода должен быть от ${MIN_MEDIA_YEAR} до ${maxMediaYear()}`
            : field === 'seasonCount'
              ? 'Допустимо не более 100 сезонов'
              : field === 'episodeCount'
                ? 'Допустимо не более 5000 серий или выпусков'
                : 'Заполните название, описание, страну и хотя бы один жанр',
        );
      }
    }
    if (preview) this.validateProgress(preview, input);
    const cast = preview?.actors.slice(0, input.actorLimit ?? 15) ?? [];
    const edits = new Map(
      (input.actorEdits ?? []).map((edit) => [edit.personId, edit]),
    );
    if (
      edits.size !== (input.actorEdits?.length ?? 0) ||
      [...edits.keys()].some((id) => !cast.some((actor) => actor.id === id))
    ) {
      throw new BadRequestException(
        'Изменять можно только выбранных актёров без повторов',
      );
    }
    const result = await this.prisma.$transaction(
      async (tx) => {
        await lockResource(tx, 'catalog:identity');
        let movie = await tx.movie.findFirst({
          where: { tvdbType: input.type, tvdbId: Number(input.id) },
        });
        if (input.existingMovieId)
          movie = await tx.movie.findUnique({
            where: { id: input.existingMovieId },
          });
        if (!movie && existingId)
          throw new NotFoundException('Карточка не найдена');
        if (movie && edits.size)
          throw new ConflictException(
            'Фильм уже добавлен. Проверьте актёров в каталоге.',
          );
        if (!movie) {
          if (!preview || !dto)
            throw new BadRequestException('Повторите проверку карточки');
          const linked = await linkSelectedActors(
            tx,
            cast.map((actor) => {
              const name = edits.get(actor.id)?.name;
              return name
                ? {
                    ...actor,
                    nameAliases: [...(actor.nameAliases ?? []), name],
                  }
                : actor;
            }),
            user,
            input.actorLinks,
          );
          for (const actor of cast) {
            const edit = edits.get(actor.id);
            const localId = linked.get(actor.id);
            if (localId) {
              if (edit)
                await this.actorService.patchInTransaction(
                  tx,
                  localId,
                  edit,
                  user,
                );
              dto.actorIds.push(localId);
              continue;
            }
            const stored = await tx.actor.upsert({
              where: { tvdbId: Number(actor.id) },
              update: {},
              create: {
                tvdbId: Number(actor.id),
                name: actor.name,
                originalName: actor.originalName,
                nameAliases: actor.nameAliases,
                createdById: user.role === 'ADMIN' ? null : user.id,
              },
            });
            if (
              !edit?.name &&
              actor.originalName &&
              stored.name === actor.originalName &&
              !stored.originalName
            ) {
              await tx.actor.updateMany({
                where: {
                  id: stored.id,
                  name: actor.originalName,
                  originalName: null,
                },
                data: {
                  name: actor.name,
                  originalName: actor.originalName,
                  nameAliases: actor.nameAliases,
                },
              });
            }
            if (edit)
              await this.actorService.patchInTransaction(
                tx,
                stored.id,
                edit,
                user,
              );
            dto.actorIds.push(stored.id);
          }
          movie = await this.movies.create(dto, user, tx);
          await tx.movie.update({
            where: { id: movie.id },
            data: {
              tvdbId: Number(input.id),
              tvdbType: input.type,
              titleEn: preview.titleEn,
              originalTitle: preview.originalTitle || null,
              titleAliases: [
                ...new Set(
                  [
                    preview.title,
                    preview.titleEn ?? '',
                    preview.originalTitle,
                    ...preview.aliases,
                  ]
                    .map(normalizeMovieTitle)
                    .filter(Boolean),
                ),
              ],
              descriptionLanguage:
                input.descriptionLanguage ?? preview.descriptionLanguage,
            },
          });
        }
        if (movie.isSerial !== (input.type === 'series'))
          throw new BadRequestException('Формат выбранной карточки отличается');
        await lockResource(tx, `movie:${movie.id}`);
        await lockResource(tx, `collection:${user.id}:${movie.id}`);
        const existing = await tx.userMovie.findUnique({
          where: { userId_movieId: { userId: user.id, movieId: movie.id } },
        });
        if (existing) return { movieId: movie.id, alreadyInCollection: true };
        this.validateProgress(movie, input);
        await this.collection.create(
          user.id,
          {
            movieId: movie.id,
            watchStatus: WatchStatus.NOT_STARTED,
            seeLater: true,
            ...input.collection,
          },
          tx,
        );
        return { movieId: movie.id, alreadyInCollection: false };
      },
      { timeout: 15000 },
    );
    invalidateDataCache(this.prisma);
    return result;
  }
}
