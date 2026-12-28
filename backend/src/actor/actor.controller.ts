import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  BadRequestException,
} from '@nestjs/common';
import {
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { ActorService } from './actor.service';
import { CreateActorDto, PatchActorDto } from './dto/create-actor.dto';
import { FavoriteActorDto } from './dto/favorite-actor.dto';
import {
  AuthCatalogWrite,
  AuthProtected,
  Authorized,
} from '../common/decorators';
import type { User } from '../generated/prisma/client';
import {
  queryBoolean,
  queryInteger,
  queryString,
  queryEnum,
} from '../common/utils/query-value';
import { isPlainText } from '../common/validation/plain-text';

const MAX_LIMIT = 100;
const DEFAULT_LIMIT = 20;

@ApiTags('Actors')
@Controller('actors')
export class ActorController {
  constructor(private readonly actorService: ActorService) {}

  @AuthCatalogWrite()
  @Post()
  @ApiOperation({
    summary: 'Создать актёра',
    description: 'Любой залогиненный пользователь; лимит запросов',
  })
  @ApiOkResponse({ description: 'Создано' })
  public create(@Body() dto: CreateActorDto, @Authorized() user: User) {
    return this.actorService.create(dto, user);
  }

  @Get()
  @ApiOperation({ summary: 'Список актёров' })
  @ApiOkResponse({ description: 'Страница' })
  public findAll(
    @Query('q') q?: unknown,
    @Query('limit') limitRaw?: unknown,
    @Query('offset') offsetRaw?: unknown,
    @Query('order') orderRaw?: unknown,
  ) {
    return this.actorService.findMany({
      ...this.page(q, limitRaw, offsetRaw),
      order: queryEnum(orderRaw, 'order', ['name', 'ru-first']),
    });
  }

  private page(q: unknown, limitRaw: unknown, offsetRaw: unknown) {
    const limit = queryInteger(limitRaw, 'limit', DEFAULT_LIMIT, 1, MAX_LIMIT);
    const offset = queryInteger(offsetRaw, 'offset', 0, 0, 2147483647);
    const search = queryString(q, 'q');
    if (search && (search.length > 200 || !isPlainText(search)))
      throw new BadRequestException(
        'Поисковый запрос должен содержать не больше 200 символов без управляющих знаков',
      );
    return { limit, offset, q: search };
  }

  @Get('library')
  @AuthProtected()
  @ApiOperation({ summary: 'Актёры медиатеки и личные отметки' })
  public library(
    @Authorized() user: User,
    @Query('q') q?: unknown,
    @Query('limit') limit?: unknown,
    @Query('offset') offset?: unknown,
    @Query('favoritesOnly') favorites?: unknown,
    @Query('view') view?: unknown,
  ) {
    const page = {
      ...this.page(q, limit, offset),
      favoritesOnly: queryBoolean(favorites, 'favoritesOnly'),
    };
    if (queryEnum(view, 'view', ['directory', 'films']) === 'films')
      return this.actorService.films(user.id, page);
    return this.actorService.findMany({ ...page, viewer: user.id });
  }

  @Patch(':id/favorite')
  @AuthProtected()
  @ApiOperation({ summary: 'Изменить личную отметку избранного актёра' })
  public favorite(
    @Param('id') id: string,
    @Body() dto: FavoriteActorDto,
    @Authorized() user: User,
  ) {
    return this.actorService.setFavorite(user.id, id, dto.favorite);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Актёр по id' })
  @ApiNotFoundResponse({ description: 'Не найден' })
  public findById(@Param('id') id: string) {
    return this.actorService.findById(id);
  }

  @AuthCatalogWrite()
  @Patch(':id')
  @ApiOperation({
    summary: 'Обновить актёра',
    description:
      'Автор записи или администратор. Общие записи меняет только администратор.',
  })
  @ApiNotFoundResponse()
  public patch(
    @Param('id') id: string,
    @Body() dto: PatchActorDto,
    @Authorized() user: User,
  ) {
    return this.actorService.patch(id, dto, user);
  }
}
