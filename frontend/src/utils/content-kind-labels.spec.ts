import { describe, expect, it } from "vitest";
import {
  formatAverageRating,
  movieCardMeta,
  movieCardTitle,
} from "./format-movie.utils";
import {
  alignChipsToQuotedTitles,
  expandMessageWithMovieUrls,
} from "./chatComposeExpand";
import type { Router } from "vue-router";

describe("Подписи категорий и ссылки одноимённых произведений", () => {
  it("показывает общую оценку с запятой и не придумывает балл для пустой карточки", () => {
    expect(formatAverageRating(8.5)).toBe("8,5");
    expect(formatAverageRating(9)).toBe("9,0");
    expect(formatAverageRating(null)).toBeNull();
    expect(formatAverageRating(Number.NaN)).toBeNull();
  });

  it("оставляет привычные заголовки старых фильмов и сериалов", () => {
    expect(movieCardTitle({ title: "Фильм", isSerial: false })).toBe("Фильм");
    expect(movieCardTitle({ title: "Сериал", isSerial: true })).toBe(
      "Сериал (сериал)"
    );
  });

  it("показывает категорию аниме в заголовке карточки", () => {
    expect(
      movieCardTitle({
        title: "Тайтл",
        isSerial: true,
        ...{ contentKind: "ANIME" as const },
      })
    ).toBe("Тайтл (аниме-сериал)");
  });

  it("разделяет год и страну отступом, сохраняя обе подписи", () => {
    const movie = {
      title: "Кино",
      publishDate: "2022-01-01",
      countryCodes: ["US"],
    };

    expect(movieCardMeta(movie)).toBe("2022\u2002США");
    expect(movieCardMeta({ ...movie, countryCodes: [] })).toBe("2022");
    expect(movieCardMeta({ ...movie, publishDate: null })).toBe("США");
    expect(
      movieCardTitle({ ...movie, contentKind: "TV_SHOW", isSerial: true })
    ).toBe("Кино (тв-шоу с выпусками)");
  });

  it("не подставляет случайную ссылку при двух чипах с одинаковой подписью", () => {
    const chips = [
      { title: "Маяк", movieId: "one" },
      { title: "Маяк", movieId: "two" },
    ];

    expect(alignChipsToQuotedTitles("«Маяк»", chips)).toEqual([]);
    expect(expandMessageWithMovieUrls("«Маяк»", chips, {} as Router)).toBe(
      "«Маяк»"
    );
  });
});
