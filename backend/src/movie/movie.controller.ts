import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  UseGuards,
  UnauthorizedException,
  HttpStatus,
  Param,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import MovieService from './movie.service';
import { OptionalJwtGuard } from '../common/guards/auth.guard';
import { CreateMovieRequest, MovieResponse, PatchMovieDto } from './dto';
import {
  parseCountryFilters,
  parseCsvOrRepeated,
  parseGenreFilters,
} from '../common/utils/parse-query-filters';
import {
  ApiConflictResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiResponse,
  ApiTags,
  ApiQuery,
} from '@nestjs/swagger';
import { MoviesStatsResponse } from './dto/movies-stats.dto';
import { ReviewResponse } from '../review/dto/review.dto';
import {
  AuthCatalogWrite,
  AuthProtected,
  Authorized,
} from '../common/decorators';
import type { User } from '../generated/prisma/client';
import { ContentKind } from '../generated/prisma/enums';
import {
  queryDate,
  queryInteger,
  queryString,
  queryBoolean,
  queryEnum,
} from '../common/utils/query-value';

@ApiTags('Movies')
@Controller('movies')
export class MovieController {
  constructor(private readonly movieService: MovieService) {}

  @ApiOperation({ summary: 'Страница каталога с поиском и фильтрами' })
  @ApiQuery({
    name: 'limit',
    required: false,
    type: Number,
    description: 'Размер порции от 1 до 100, по умолчанию 20',
  })
  @ApiQuery({
    name: 'offset',
    required: false,
    type: Number,
    description: 'Смещение от 0 до 1000000, по умолчанию 0',
  })
  @ApiOkResponse({
    description:
      'items — фильмы, total — число совпадений, limit и offset — параметры порции',
  })
  @ApiQuery({ name: 'missingOnly', required: false, type: Boolean })
  @Header('Cache-Control', 'private, no-store')
  @UseGuards(OptionalJwtGuard)
  @Get('page')
  public findPage(
    @Query('q') query?: unknown,
    @Query('genres') genres?: string | string[],
    @Query('countryCode') countryCode?: string | string[],
    @Query('publishDateFrom') publishDateFrom?: string,
    @Query('publishDateTo') publishDateTo?: string,
    @Query('actorIds') actorIds?: string | string[],
    @Query('limit') limit?: unknown,
    @Query('offset') offset?: unknown,
    @Query('contentKind') contentKind?: unknown,
    @Query('isSerial') isSerial?: unknown,
    @Query('missingOnly') missingRaw?: unknown,
    @Authorized() viewer?: User,
  ): ReturnType<MovieService['findPage']> {
    const missingOnly = queryBoolean(missingRaw, 'missingOnly');
    if (missingOnly && !viewer) throw new UnauthorizedException();
    return this.movieService.findPage(
      {
        contentKind: queryEnum(
          contentKind,
          'contentKind',
          Object.values(ContentKind),
        ),
        isSerial: queryBoolean(isSerial, 'isSerial'),
        genres: parseGenreFilters(genres),
        countryCodes: parseCountryFilters(countryCode),
        publishDateFrom: queryDate(publishDateFrom, 'publishDateFrom'),
        publishDateTo: queryDate(publishDateTo, 'publishDateTo'),
        actorIds: parseCsvOrRepeated(actorIds),
      },
      queryString(query, 'q'),
      queryInteger(limit, 'limit', 20, 1, 100),
      queryInteger(offset, 'offset', 0, 0, 1_000_000),
      viewer ? { userId: viewer.id, missingOnly } : undefined,
    );
  }

  @ApiOperation({
    summary: 'Получить список фильмов',
    description: 'Возвращает список всех фильмов',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Фильмы найдены',
    type: [MovieResponse],
  })
  @Get()
  public findAll(
    @Query('genres') genres?: string | string[],
    @Query('countryCode') countryCode?: string | string[],
    @Query('publishDateFrom') publishDateFrom?: string,
    @Query('publishDateTo') publishDateTo?: string,
    @Query('actorIds') actorIds?: string | string[],
    @Query('contentKind') contentKind?: unknown,
    @Query('isSerial') isSerial?: unknown,
  ) {
    return this.movieService.findAll({
      contentKind: queryEnum(
        contentKind,
        'contentKind',
        Object.values(ContentKind),
      ),
      isSerial: queryBoolean(isSerial, 'isSerial'),
      genres: parseGenreFilters(genres),
      countryCodes: parseCountryFilters(countryCode),
      publishDateFrom: queryDate(publishDateFrom, 'publishDateFrom'),
      publishDateTo: queryDate(publishDateTo, 'publishDateTo'),
      actorIds: parseCsvOrRepeated(actorIds),
    });
  }

  @Get('suggestions')
  @AuthProtected()
  public suggestions(
    @Authorized() user: User,
    @Query('q') q?: unknown,
    @Query('limit') limit?: unknown,
  ) {
    return this.movieService.suggestions(
      user.id,
      queryString(q, 'q'),
      queryInteger(limit, 'limit', 10, 1, 25),
    );
  }

  @Get('title-candidates')
  @AuthProtected()
  public titleCandidates(
    @Query('title') title?: unknown,
  ): ReturnType<MovieService['titleCandidates']> {
    return this.movieService.titleCandidates(queryString(title, 'title') ?? '');
  }

  @ApiOperation({
    summary: 'Поиск фильмов',
    description: 'Поиск по названию и/или жанру',
  })
  @ApiOkResponse({
    description: 'Фильмы найдены',
    type: [MovieResponse],
  })
  @ApiNotFoundResponse({
    description: 'Фильмы не найдены',
  })
  @Get('search')
  public search(
    @Query('q') query?: unknown,
    @Query('genres') genres?: string | string[],
    @Query('countryCode') countryCode?: string | string[],
    @Query('publishDateFrom') publishDateFrom?: string,
    @Query('publishDateTo') publishDateTo?: string,
    @Query('actorIds') actorIds?: string | string[],
    @Query('contentKind') contentKind?: unknown,
    @Query('isSerial') isSerial?: unknown,
  ) {
    return this.movieService.search(queryString(query, 'q'), {
      contentKind: queryEnum(
        contentKind,
        'contentKind',
        Object.values(ContentKind),
      ),
      isSerial: queryBoolean(isSerial, 'isSerial'),
      genres: parseGenreFilters(genres),
      countryCodes: parseCountryFilters(countryCode),
      publishDateFrom: queryDate(publishDateFrom, 'publishDateFrom'),
      publishDateTo: queryDate(publishDateTo, 'publishDateTo'),
      actorIds: parseCsvOrRepeated(actorIds),
    });
  }

  @ApiOperation({
    summary: 'Получить статистику по фильмам и сериалам',
    description:
      'Возвращает статистику по всем фильмам, сериалам, просмотреть позже и избранному',
  })
  @ApiOkResponse({
    description: 'Статистика получена',
    type: MoviesStatsResponse,
  })
  @ApiNotFoundResponse({
    description: 'Статистика не получена',
  })
  @Get('stats')
  public getMoviesStats(): Promise<MoviesStatsResponse> {
    return this.movieService.getMoviesStats();
  }

  @ApiOperation({
    summary: 'Получить фильм по айди',
    description: 'Возвращает информацию о фильме',
  })
  @ApiOkResponse({
    description: 'Фильмы найден',
    type: MovieResponse,
  })
  @ApiNotFoundResponse({
    description: 'Фильм не найден',
    example: {
      status: HttpStatus.NOT_FOUND,
      message: 'Фильм не найден',
      timestamp: '2025-07-12',
      path: '/movie/:id',
    },
  })
  @Get(':id')
  public findById(@Param('id') id: string) {
    return this.movieService.findById(id);
  }

  @ApiOperation({
    summary: 'Похожие тайтлы',
    description:
      'scope=collection (по умолчанию) — непросмотренные тайтлы из коллекции пользователя того же жанра',
  })
  @ApiOkResponse({ description: 'Список похожих (может быть пустым)' })
  @AuthProtected()
  @Get(':id/similar')
  public findSimilar(
    @Param('id') id: string,
    @Authorized() user: User,
    @Query('limit') limitRaw?: string,
  ) {
    const limit = queryInteger(limitRaw, 'limit', 4, 1, 12);

    return this.movieService.findSimilarFromCollection(id, user.id, limit);
  }

  @ApiOperation({
    summary: 'Получить актеров по айди фильма',
    description: 'Возвращает информацию о актерах у фильма',
  })
  @ApiOkResponse({
    description: 'Актеры найдены',
  })
  @ApiNotFoundResponse({
    description: 'Актеры не найдены',
  })
  @Get(':id/actors')
  public getActorsByMovieId(
    @Param('id') id: string,
    @Query('take') take?: string,
  ) {
    return this.movieService.getActorsByMovieId(id, take);
  }

  @ApiOperation({
    summary: 'Получить отзывы по айди фильма',
    description: 'Возвращает информацию об отзывах у фильма',
  })
  @ApiOkResponse({
    description:
      'Список отзывов к фильму. Пустой массив, если отзывов нет или фильма с таким id нет в связке.',
    type: [ReviewResponse],
  })
  @Get(':id/reviews')
  public getReviewsByMovieId(
    @Param('id') id: string,
    @Query('take') take?: string,
  ) {
    return this.movieService.getReviewsByMovieId(id, take);
  }

  @ApiOperation({
    summary: 'Создать фильм',
    description: 'Создаёт фильм в каталоге (нужен вход; лимит запросов)',
  })
  @ApiOkResponse({
    description: 'Фильм создан',
    type: MovieResponse,
  })
  @ApiConflictResponse({
    description:
      'Фильм с таким же названием (с учётом регистра и пробелов) уже есть в каталоге',
  })
  @AuthCatalogWrite()
  @Post()
  public create(@Body() dto: CreateMovieRequest, @Authorized() user: User) {
    return this.movieService.create(dto, user);
  }

  @ApiOperation({
    summary: 'Обновить фильм',
    description: 'Обновляет фильм целиком по ID',
  })
  @ApiOkResponse({
    description: 'Фильм обновлен',
    type: Boolean,
  })
  @ApiNotFoundResponse({
    description: 'Фильм не найден',
  })
  @AuthCatalogWrite()
  @Put(':id')
  public update(
    @Param('id') id: string,
    @Body() dto: CreateMovieRequest,
    @Authorized() user: User,
  ) {
    return this.movieService.update(id, dto, user);
  }

  @ApiOperation({
    summary: 'Обновить фильм',
    description: 'Обновляет переданные поля фильма по ID',
  })
  @ApiOkResponse({
    description: 'Фильм обновлен частично',
    type: Boolean,
  })
  @ApiNotFoundResponse({
    description: 'Фильм не найден',
  })
  @AuthCatalogWrite()
  @Patch(':id')
  public patch(
    @Param('id') id: string,
    @Body() dto: PatchMovieDto,
    @Authorized() user: User,
  ) {
    return this.movieService.patch(id, dto, user);
  }

  @ApiOperation({
    summary: 'Удалить фильм',
    description: 'Удаляет фильм по ID',
  })
  @ApiOkResponse({
    description: 'Фильм удален',
    type: Boolean,
  })
  @ApiNotFoundResponse({
    description: 'Фильм не найден',
  })
  @AuthCatalogWrite()
  @Delete(':id')
  public delete(@Param('id') id: string, @Authorized() user: User) {
    return this.movieService.delete(id, user);
  }
}
