import type { Router } from "vue-router";
import { buildMovieDetailAbsoluteUrl } from "@/utils/movieShareLink";

export type MovieChip = { movieId: string; title: string };

export function dedupeMovieChipsById(pool: MovieChip[]): MovieChip[] {
  const byId = new Map<string, MovieChip>();

  for (const c of pool) {
    if (!byId.has(c.movieId)) {
      byId.set(c.movieId, c);
    }
  }

  return [...byId.values()];
}

/**
 * Оставляет не более одного чипа на movieId: порядок — первое появление «title» в тексте.
 */
export function alignChipsToQuotedTitles(
  text: string,
  pool: MovieChip[]
): MovieChip[] {
  const dedupedPool = dedupeMovieChipsById(pool);
  const result: MovieChip[] = [];
  const seenMovieIds = new Set<string>();
  const re = /«([^»]+)»/g;
  let m: RegExpExecArray | null;

  while ((m = re.exec(text)) !== null) {
    const title = m[1];
    const matches = dedupedPool.filter((c) => c.title === title);
    const chip = matches.length === 1 ? matches[0] : undefined;

    if (chip && !seenMovieIds.has(chip.movieId)) {
      result.push(chip);
      seenMovieIds.add(chip.movieId);
    }
  }

  return result;
}

/**
 * Подставляет URL у каждого «title», если для строки есть чип (одинаковый фильм — одна ссылка).
 */
export function expandMessageWithMovieUrls(
  text: string,
  chips: MovieChip[],
  router: Router
): string {
  const byTitle = new Map<string, MovieChip>();
  const ambiguousTitles = new Set<string>();

  for (const c of dedupeMovieChipsById(chips)) {
    if (!byTitle.has(c.title)) {
      byTitle.set(c.title, c);
    } else {
      ambiguousTitles.add(c.title);
    }
  }

  return text.replace(/«([^»]+)»/g, (full, titleInner: string) => {
    const chip = ambiguousTitles.has(titleInner)
      ? undefined
      : byTitle.get(titleInner);

    if (!chip) {
      return full;
    }

    const url = buildMovieDetailAbsoluteUrl(router, chip.movieId, chip.title);

    return `«${chip.title}» ${url}`;
  });
}

const MOVIE_LINK = /(?:«([^»]+)»\s+)?(https?:\/\/[^\s<>"']+)/gi;

/**
 * Убирает из текста URL после «title», возвращает очищенный текст и movieId из /detail/:id.
 */
export function stripMovieUrlsFromText(text: string): {
  cleaned: string;
  extracted: MovieChip[];
} {
  const extracted: MovieChip[] = [];
  const cleaned = text.replace(
    MOVIE_LINK,
    (whole: string, quoted: string | undefined, urlStr: string) => {
      try {
        const url = new URL(urlStr);
        const movieId = /^\/detail\/([\w-]+)\/?$/.exec(url.pathname)?.[1];
        const title = quoted ?? url.searchParams.get("shareTitle")?.trim();

        if (url.origin !== window.location.origin || !movieId || !title) {
          return whole;
        }

        if (!extracted.some((chip) => chip.movieId === movieId)) {
          extracted.push({ movieId, title });
        }

        return `«${title}»`;
      } catch {
        return whole;
      }
    }
  );

  return { cleaned, extracted };
}
