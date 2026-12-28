import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import type { Prisma } from '../generated/prisma/client';
import { movieTitleFilter } from '../common/utils/movie-title-filter';
import { lockResource } from '../common/utils/transaction-lock';
import {
  SetListMembershipDto,
  AddMovieToListDto,
  CreateUserListDto,
  UpdateUserListDto,
} from './dto';

@Injectable()
export class UserListService {
  constructor(private readonly prismaService: PrismaService) {}

  private normalizeName(name: string): string {
    return name.trim().toLowerCase().replace(/\s+/g, ' ');
  }

  private normalizeLabels(labels?: string[]): string[] {
    if (!labels?.length) {
      return [];
    }

    const unique = new Set<string>();

    for (const raw of labels) {
      const normalized = raw.trim();

      if (normalized) {
        unique.add(normalized);
      }
    }

    return Array.from(unique);
  }

  private async getOwnedList(
    userId: string,
    listId: string,
    tx: Prisma.TransactionClient = this.prismaService,
  ) {
    const list = await tx.userList.findFirst({
      where: {
        id: listId,
        userId,
      },
    });

    if (!list) {
      throw new NotFoundException('Список не найден');
    }

    return list;
  }

  public async findAllByUser(userId: string, movieId?: string, title?: string) {
    const [lists, membership] = await Promise.all([
      this.prismaService.userList.findMany({
        where: {
          userId,
          ...(title
            ? { items: { some: { movie: movieTitleFilter(title) } } }
            : {}),
        },
        include: {
          _count: { select: { items: true } },
          items: {
            orderBy: [{ addedAt: 'desc' }, { id: 'desc' }],
            take: 3,
            select: {
              movie: {
                select: {
                  id: true,
                  title: true,
                  poster: { select: { url: true, thumbnailUrl: true } },
                },
              },
            },
          },
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      }),
      movieId
        ? this.prismaService.userListItem.findMany({
            where: { movieId, list: { userId } },
            select: { listId: true },
          })
        : Array<{ listId: string }>(),
    ]);
    const matches = new Set(membership.map((row) => row.listId));
    return lists.map(({ items, ...list }) => ({
      ...list,
      covers: items.map((item) => item.movie),
      containsMovie: movieId ? matches.has(list.id) : undefined,
    }));
  }

  public async findById(userId: string, listId: string) {
    const list = await this.prismaService.userList.findFirst({
      where: {
        id: listId,
        userId,
      },
      include: {
        items: {
          include: {
            movie: {
              include: {
                poster: true,
                actors: true,
              },
            },
          },
          orderBy: {
            addedAt: 'desc',
          },
        },
      },
    });

    if (!list) {
      throw new NotFoundException('Список не найден');
    }

    return list;
  }

  public async create(userId: string, dto: CreateUserListDto) {
    const nameNormalized = this.normalizeName(dto.name);
    return this.prismaService.$transaction(async (tx) => {
      if (dto.movieId)
        await this.requireCollectionEntry(tx, userId, dto.movieId);
      try {
        return await tx.userList.create({
          data: {
            userId,
            name: dto.name.trim(),
            nameNormalized,
            description: dto.description?.trim() || null,
            color: dto.color ?? undefined,
            labels: this.normalizeLabels(dto.labels),
            items: dto.movieId
              ? { create: { movieId: dto.movieId } }
              : undefined,
          },
          include: { _count: { select: { items: true } } },
        });
      } catch (error) {
        if ((error as { code?: string }).code === 'P2002')
          throw new ConflictException(
            'Список с таким названием уже существует',
          );
        throw error;
      }
    });
  }

  private async requireCollectionEntry(
    tx: Prisma.TransactionClient,
    userId: string,
    movieId: string,
  ): Promise<void> {
    await lockResource(tx, `collection:${userId}:${movieId}`);
    const entry = await tx.userMovie.findUnique({
      where: { userId_movieId: { userId, movieId } },
      select: { movieId: true },
    });
    if (!entry)
      throw new NotFoundException(
        'Фильм сначала нужно добавить в вашу коллекцию, затем в список',
      );
  }

  public async setMembership(
    userId: string,
    dto: SetListMembershipDto,
  ): Promise<string[]> {
    const { listIds, movieId, include } = dto;
    return this.prismaService.$transaction(async (tx) => {
      const owned = await tx.userList.count({
        where: { userId, id: { in: listIds } },
      });
      if (owned !== listIds.length)
        throw new NotFoundException('Список не найден');
      await this.requireCollectionEntry(tx, userId, movieId);
      if (include) {
        const created = await tx.userListItem.createManyAndReturn({
          data: listIds.map((listId) => ({ movieId, listId })),
          skipDuplicates: true,
          select: { listId: true },
        });
        return created.map((item) => item.listId);
      }
      const where = { movieId, listId: { in: listIds } };
      const items = await tx.userListItem.findMany({
        where,
        select: { id: true, listId: true },
      });
      await tx.userListItem.deleteMany({
        where: { id: { in: items.map((item) => item.id) } },
      });
      return items.map((item) => item.listId);
    });
  }

  public async update(userId: string, listId: string, dto: UpdateUserListDto) {
    const list = await this.getOwnedList(userId, listId);

    let name: string | undefined;
    let nameNormalized: string | undefined;

    if (dto.name !== undefined) {
      name = dto.name.trim();
      nameNormalized = this.normalizeName(dto.name);

      if (nameNormalized !== list.nameNormalized) {
        const existing = await this.prismaService.userList.findFirst({
          where: {
            userId,
            nameNormalized,
            NOT: {
              id: listId,
            },
          },
          select: { id: true },
        });

        if (existing) {
          throw new ConflictException(
            'Список с таким названием уже существует',
          );
        }
      }
    }

    return this.prismaService.userList.update({
      where: { id: listId, userId },
      data: {
        name,
        nameNormalized,
        description:
          dto.description !== undefined
            ? (dto.description?.trim() ?? null)
            : undefined,
        color: dto.color !== undefined ? dto.color : undefined,
        labels: dto.labels ? this.normalizeLabels(dto.labels) : undefined,
      },
      include: {
        _count: {
          select: {
            items: true,
          },
        },
      },
    });
  }

  public async delete(userId: string, listId: string) {
    await this.getOwnedList(userId, listId);

    await this.prismaService.userList.delete({
      where: { id: listId },
    });

    return true;
  }

  public async addMovie(
    userId: string,
    listId: string,
    dto: AddMovieToListDto,
  ) {
    return this.prismaService.$transaction(async (tx) => {
      await this.getOwnedList(userId, listId, tx);
      await this.requireCollectionEntry(tx, userId, dto.movieId);

      try {
        return await tx.userListItem.create({
          data: {
            listId,
            movieId: dto.movieId,
          },
          include: {
            movie: {
              include: {
                poster: true,
                actors: true,
              },
            },
          },
        });
      } catch (error: unknown) {
        const code = (error as { code?: string }).code;

        if (code === 'P2002') {
          throw new ConflictException('Фильм уже добавлен в этот список');
        }

        throw error;
      }
    });
  }

  public async removeMovie(userId: string, listId: string, movieId: string) {
    await this.getOwnedList(userId, listId);

    const item = await this.prismaService.userListItem.findFirst({
      where: {
        listId,
        movieId,
      },
      select: {
        id: true,
      },
    });

    if (!item) {
      throw new NotFoundException('Фильм не найден в этом списке');
    }

    await this.prismaService.userListItem.delete({
      where: {
        id: item.id,
      },
    });

    return true;
  }
}
