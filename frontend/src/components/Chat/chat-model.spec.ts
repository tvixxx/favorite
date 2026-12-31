import { describe, expect, it } from "vitest";
import {
  grouped,
  sharedChoices,
  chatFilmId,
  previewText,
  canSwipeBack,
} from "./chat-model";

const a = {
  id: "a",
  senderId: "me",
  receiverId: "peer",
  content: "Первое",
  createdAt: "2026-12-30T12:00:00Z",
  isRead: true,
};
const b = { ...a, id: "b", createdAt: "2026-12-30T12:05:00Z" };

describe("Диалог", () => {
  it("объединяет соседние сообщения только в пределах пяти минут", () => {
    expect(grouped(a, b)).toBe(true);
    expect(grouped(a, { ...b, createdAt: "2026-12-30T12:05:01Z" })).toBe(false);
    expect(grouped(a, { ...b, senderId: "other" })).toBe(false);
    expect(grouped(a, { ...b, replyToId: a.id })).toBe(false);
    expect(grouped({ ...a, pollMovieIds: ["one", "two"] }, b)).toBe(false);
  });

  it("различает ожидание, отсутствие совпадений и общий выбор", () => {
    const poll = { ...a, pollMovieIds: ["x", "y"], myVotes: ["x"] };

    expect(sharedChoices(poll)).toBeNull();
    expect(sharedChoices({ ...poll, peerVotes: ["y"] })).toEqual([]);
    expect(sharedChoices({ ...poll, peerVotes: ["x", "y"] })).toEqual(["x"]);
  });

  it("принимает только внутренние ссылки на фильм и не теряет текст цитаты", () => {
    const link = location.origin + "/detail/abc?shareTitle=Title";

    expect(chatFilmId(link)).toBe("abc");
    expect(chatFilmId("https://external.test/detail/abc")).toBeNull();
    expect(previewText("Смотри «Фильм» " + link)).toBe("Смотри «Фильм»");
  });

  it("отличает свайп к списку от вертикальной прокрутки", () => {
    expect(canSwipeBack(100, 10)).toBe(true);
    expect(canSwipeBack(100, 88)).toBe(false);
    expect(canSwipeBack(-100, 0)).toBe(false);
  });
});
