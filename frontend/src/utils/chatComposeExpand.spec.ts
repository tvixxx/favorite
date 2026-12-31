import { describe, expect, it } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";
import {
  expandMessageWithMovieUrls,
  stripMovieUrlsFromText,
} from "./chatComposeExpand";
import { parseChatMessageContent } from "./chatMessageSegments";

describe("Вставка фильмов в сообщение", () => {
  it.each([
    "«Обзор» https://example.org/article",
    "«Видео» https://example.org/detail/one",
    "https://example.org/detail/one?shareTitle=Видео",
    "«Список» " + location.origin + "/lists",
    "«Не ссылка» https://%",
  ])("не заменяет ссылку на постороннюю страницу — %s", (text) => {
    expect(stripMovieUrlsFromText(text)).toEqual({
      cleaned: text,
      extracted: [],
    });
  });

  it("сохраняет два разных фильма, текст и эмодзи при повторной отправке", () => {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: "/detail/:id", name: "detail", component: {} }],
    });
    const { cleaned, extracted } = stripMovieUrlsFromText(
      "🍿 «Маяк» " +
        location.origin +
        "/detail/one\nили " +
        location.origin +
        "/detail/two?shareTitle=" +
        encodeURIComponent("Дюна (сериал)") +
        " ❤️"
    );

    expect(cleaned).toBe("🍿 «Маяк»\nили «Дюна (сериал)» ❤️");

    const wire = expandMessageWithMovieUrls(cleaned, extracted, router);

    expect(parseChatMessageContent(wire)).toMatchObject([
      { type: "text", text: "🍿 " },
      {
        type: "movie",
        title: "Маяк",
        url: expect.stringContaining("/detail/one?"),
      },
      { type: "text", text: "\nили " },
      {
        type: "movie",
        title: "Дюна (сериал)",
        url: expect.stringContaining("/detail/two?"),
      },
      { type: "text", text: " ❤️" },
    ]);
  });
});
