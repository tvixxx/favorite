import { ConflictException } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client';
import type { CatalogUser } from '../common/utils/catalog-owner';
import { lockResource } from '../common/utils/transaction-lock';
import type { TvdbPreview } from './tvdb.types';
import type { TvdbImportDto } from './tvdb.dto';

type Cast = TvdbPreview['actors'];
type Match = { personId: string; actorId: string };

async function candidates(
  db: Prisma.TransactionClient,
  cast: Cast,
  user: CatalogUser,
): Promise<Match[]> {
  if (!cast.length) return [];
  const names = cast.flatMap((actor) =>
    [actor.name, actor.originalName, ...(actor.nameAliases ?? [])]
      .filter(Boolean)
      .map((name) => ({ person: actor.id, name })),
  );
  return db.$queryRaw<Match[]>`
    WITH names AS (
      SELECT DISTINCT person, actor_latin_key(actor_name_key(name)) AS key
      FROM jsonb_to_recordset(${JSON.stringify(names)}::jsonb) AS p(person text, name text)
    )
    SELECT DISTINCT n.person AS "personId", a.id AS "actorId"
    FROM actors a
    CROSS JOIN LATERAL unnest(array_prepend(a.name, array_prepend(a.original_name, a.name_aliases))) alias
    JOIN names n ON n.key = actor_latin_key(actor_name_key(alias))
    WHERE a.tvdb_id IS NULL AND n.key <> ''
      AND (${user.role === 'ADMIN'} OR a.created_by_id = ${user.id})
      AND NOT EXISTS (SELECT 1 FROM actors bound WHERE bound.tvdb_id = n.person::integer)
    ORDER BY n.person, a.id
  `;
}

export async function previewActorMatches(
  db: Prisma.TransactionClient,
  cast: Cast,
  user: CatalogUser,
) {
  const matches = await candidates(db, cast, user);
  if (!matches.length) return [];
  const records = await db.actor.findMany({
    where: { id: { in: matches.map((m) => m.actorId) } },
    select: {
      id: true,
      name: true,
      movies: { select: { title: true }, orderBy: { id: 'asc' }, take: 2 },
    },
  });
  const byId = new Map(records.map((a) => [a.id, a]));
  return matches.flatMap((match) => {
    const row = byId.get(match.actorId);
    return row
      ? [{ ...match, name: row.name, movies: row.movies.map((m) => m.title) }]
      : [];
  });
}

// Только явный выбор пользователя. Проверяем кандидатов повторно под блокировкой.
export async function linkSelectedActors(
  tx: Prisma.TransactionClient,
  cast: Cast,
  user: CatalogUser,
  links: TvdbImportDto['actorLinks'],
): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  if (!links?.length) return result;
  const conflict = () =>
    new ConflictException(
      'Состав актёров изменился. Откройте предпросмотр заново.',
    );
  if (
    new Set(links.map((l) => l.actorId)).size !== links.length ||
    new Set(links.map((l) => l.personId)).size !== links.length
  )
    throw conflict();
  for (const id of links.map((l) => l.actorId).sort())
    await lockResource(tx, `actor:${id}`);
  const options = await candidates(tx, cast, user);
  for (const link of links) {
    const actor = cast.find((a) => a.id === link.personId);
    if (
      !actor ||
      !options.some(
        (o) => o.actorId === link.actorId && o.personId === link.personId,
      )
    )
      throw conflict();
    const local = await tx.actor.findUniqueOrThrow({
      where: { id: link.actorId },
    });
    const originalName = actor.originalName ?? actor.name;
    const aliases = [
      ...new Set([
        ...local.nameAliases,
        local.originalName,
        actor.name,
        ...(actor.nameAliases ?? []),
      ]),
    ].filter(
      (value): value is string =>
        !!value && value !== local.name && value !== originalName,
    );
    await tx.actor.update({
      where: { id: link.actorId },
      data: { tvdbId: Number(actor.id), originalName, nameAliases: aliases },
    });
    result.set(actor.id, link.actorId);
  }
  return result;
}
