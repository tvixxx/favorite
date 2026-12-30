import { Controller, Get, Query } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthProtected, Authorized } from '../common/decorators';
import type { User } from '../generated/prisma/client';
import { LeaderboardQueryDto, LeaderboardTopMoviesQueryDto } from './dto';
import { LeaderboardService } from './leaderboard.service';

@ApiTags('Leaderboard')
@Controller('leaderboard')
export class LeaderboardController {
  constructor(private readonly leaderboardService: LeaderboardService) {}

  @Get('first-page-sizes')
  @AuthProtected()
  @ApiOperation({
    summary: 'Число мест на первых страницах до загрузки рейтингов',
  })
  public firstPageSizes() {
    return this.leaderboardService.firstPageSizes();
  }

  @Get('top-users')
  @AuthProtected()
  @ApiOperation({
    summary: 'Топ пользователей',
    description:
      'Рейтинг по сумме: все добавленные фильмы (не сериалы) + полностью досмотренные сериалы. Сортировка и пагинация на сервере.',
  })
  @ApiOkResponse({ description: 'Страница рейтинга' })
  public getTopUsers(
    @Query() query: LeaderboardQueryDto,
    @Authorized() viewer: User,
  ) {
    return this.leaderboardService.getTopUsers(query, viewer.id);
  }

  @Get('top-movies')
  @AuthProtected()
  @ApiOperation({
    summary: 'Топ фильмов и сериалов по пользовательской оценке',
    description:
      'Среднее personal_rate по user_movies; без оценок считается 0 для фильтра и сортировки. Фильтры: жанры, страны, дата выхода, актёры (любой из списка).',
  })
  @ApiOkResponse({ description: 'Страница топа фильмов' })
  public getTopMovies(
    @Query() query: LeaderboardTopMoviesQueryDto,
    @Authorized() viewer: User,
  ) {
    return this.leaderboardService.getTopMovies(query, viewer.id);
  }
}
