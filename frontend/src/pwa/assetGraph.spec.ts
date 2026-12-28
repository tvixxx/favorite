import { describe, expect, it } from "vitest";
import {
  assetClosure,
  includeInPrecache,
  type BuildChunk,
} from "../../build/assetGraph";

const chunk = (
  name: string,
  imports: string[] = [],
  css: string[] = []
): BuildChunk => ({
  name,
  fileName: "assets/" + name + "-Abcde_xyz.js",
  imports: imports.map((f) => "assets/" + f + "-Abcde_xyz.js"),
  isEntry: name === "index",
  viteMetadata: { importedCss: new Set(css) },
});

describe("Оболочка PWA", () => {
  it("берёт только статические зависимости экрана, включая общие и циклические", () => {
    const files = assetClosure(
      [
        chunk("index", ["common"], ["assets/entry.css"]),
        chunk("common", ["index"]),
        chunk("MovieList", ["filters"]),
        chunk("filters", ["common"], ["assets/style.css"]),
        chunk("EditForm"),
        chunk("AdminPage"),
      ],
      ["MovieList"]
    );

    expect([...files].sort()).toEqual([
      "assets/MovieList-Abcde_xyz.js",
      "assets/common-Abcde_xyz.js",
      "assets/entry.css",
      "assets/filters-Abcde_xyz.js",
      "assets/index-Abcde_xyz.js",
      "assets/style.css",
    ]);

    expect(includeInPrecache("assets/style.css", files)).toBe(true);
    expect(includeInPrecache("assets/EditForm-Abcde_xyz.js", files)).toBe(
      false
    );

    expect(includeInPrecache("assets/AdminPage-Abcde_xyz.js", files)).toBe(
      false
    );
  });

  it("явно сохраняет HTML, шрифты и регистрацию сервиса", () => {
    const empty = new Set<string>();

    for (const file of [
      "index.html",
      "favicon.svg",
      "manifest.webmanifest",
      "assets/fv-sans-regular-a.woff2",
      "assets/workbox-window.prod.es5-x.js",
    ])
      expect(includeInPrecache(file, empty)).toBe(true);
    for (const file of [
      "api/users",
      "uploads/screenshot.png",
      "assets/Feature-a.css",
      "assets/other.js",
      ".encoded/br/assets/index.js",
    ])
      expect(includeInPrecache(file, empty)).toBe(false);
  });

  it("не выпускает неполную оболочку, если точку входа переименовали", () => {
    expect(() => assetClosure([chunk("index")], ["Missing"])).toThrow(
      /Missing/
    );
  });
});
