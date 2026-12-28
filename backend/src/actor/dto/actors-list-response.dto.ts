import type { Actor } from '../../generated/prisma/client';

export interface ActorsListResponseDto {
  items: Actor[];
  letters?: Array<{ letter: string; offset: number }>;
  total: number;
  limit: number;
  offset: number;
}
