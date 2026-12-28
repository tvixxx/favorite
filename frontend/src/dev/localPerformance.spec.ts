import { describe, expect, it } from "vitest";
import {
  interactionBudget,
  layoutScore,
  requestGroup,
} from "./localPerformance";

describe("Локальная диагностика", () => {
  it("группирует события одного взаимодействия и исключает один выброс на каждые 50", () => {
    expect(interactionBudget([40, 32, 288], 3)).toBe(288);
    expect(interactionBudget([40, 32, 288], 50)).toBe(40);
    expect(interactionBudget([], 3)).toBeUndefined();
  });

  it("не смешивает окна сдвигов и изменения после пользовательского ввода", () => {
    const add = layoutScore();

    expect(add(100, 0.01, false)).toBeCloseTo(0.01);
    expect(add(200, 0.9, true)).toBeCloseTo(0.01);
    expect(add(400, 0.03, false)).toBeCloseTo(0.04);
    expect(add(2600, 0.02, false)).toBeCloseTo(0.04);
    expect(add(2700, 0.04, false)).toBeCloseTo(0.06);
  });

  it("оставляет только имена сценариев без идентификаторов и строк поиска", () => {
    expect(requestGroup("/api/users/123/movies/page")).toBe("collection");
    expect(requestGroup("/users/x/lists/membership")).toBe("lists");
    expect(requestGroup("/movies/page")).toBe("catalog");
    expect(requestGroup("/api/actors/library")).toBe("actors");
    expect(requestGroup("/auth/@me")).toBeUndefined();
  });
});
