import { describe, expect, it } from "vitest";
import { pageForRank, pageNumber, points, votes } from "./ranking";

describe("Выбор страницы рейтинга", () => {
  it("оставляет границу двадцатки на первой странице", () => {
    expect(
      [1, 20, 21, 18426, 48721].map((rank) => pageForRank(rank, 20))
    ).toEqual([1, 1, 2, 922, 2437]);
  });

  it("принимает номер с пробелами между разрядами", () => {
    expect(pageNumber("2 437", 2437)).toBe(2437);
  });

  it.each(["", "0", "-1", "1.5", "2e1", "2438"])(
    "отклоняет ввод «%s»",
    (input) => {
      expect(pageNumber(input, 2437)).toBeNull();
    }
  );

  it("согласует подписи с числом", () => {
    expect(points(21)).toBe("21 балл");
    expect(votes(12)).toBe("12 оценок");
  });
});
