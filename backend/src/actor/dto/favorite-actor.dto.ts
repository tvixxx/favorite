import { IsBoolean } from 'class-validator';

export class FavoriteActorDto {
  @IsBoolean()
  favorite: boolean;
}
