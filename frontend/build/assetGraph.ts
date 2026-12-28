import type { Plugin } from "vite";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { brotliCompressSync, constants, gzipSync } from "node:zlib";

export interface BuildChunk {
  name: string;
  fileName: string;
  isEntry: boolean;
  imports: string[];
  viteMetadata?: { importedCss: Set<string> };
}

export function assetClosure(
  chunks: BuildChunk[],
  routes: string[]
): Set<string> {
  const byFile = new Map(chunks.map((chunk) => [chunk.fileName, chunk]));
  const files = new Set<string>();

  function add(chunk: BuildChunk) {
    if (files.has(chunk.fileName)) return;
    files.add(chunk.fileName);
    for (const css of chunk.viteMetadata?.importedCss ?? []) files.add(css);
    for (const file of chunk.imports) {
      const dependency = byFile.get(file);

      if (dependency) add(dependency);
    }
  }

  chunks.filter((chunk) => chunk.isEntry).forEach(add);
  for (const name of routes) {
    const chunk = chunks.find((item) => item.name === name);

    if (!chunk) throw new Error("Не найден модуль для офлайн-оболочки " + name);
    add(chunk);
  }

  return files;
}

export function includeInPrecache(url: string, files: Set<string>) {
  return (
    files.has(url) ||
    /^(?:index\.html|manifest\.webmanifest|favicon\.(?:svg|ico)|apple-touch-icon\.png|pwa-\d+\.png)$/.test(
      url
    ) ||
    /^assets\/(?:fv-(?:display|sans)-[^/]+\.woff2|workbox-window\.[^/]+\.js)$/.test(
      url
    )
  );
}

export function libraryAssets() {
  let critical = new Set<string>();
  const plugin: Plugin = {
    name: "favorite-library-assets",
    enforce: "post",
    apply: "build",
    async writeBundle(options, bundle) {
      if (!options.dir) return;

      const outputs = Object.values(bundle);
      const chunks = outputs.filter((item) => item.type === "chunk");
      const collection = assetClosure(chunks, ["LibraryLayout", "MovieList"]);

      critical = assetClosure(chunks, [
        "LibraryLayout",
        "MovieList",
        "MovieDetail",
        "CatalogPage",
        "LoginUser",
      ]);

      const dir = join(options.dir, ".encoded");

      await Promise.all(
        ["br", "gzip"].map((name) =>
          mkdir(join(dir, name, "assets"), { recursive: true })
        )
      );

      const journey = assetClosure(chunks, [
        "LibraryLayout",
        "MovieList",
        "MovieDetail",
        "CatalogPage",
      ]);
      const summaries = [
        { label: "Старт", files: assetClosure(chunks, []) },
        { label: "Коллекция", files: collection },
        { label: "Коллекция, каталог и фильм", files: journey },
        { label: "Оболочка PWA", files: critical },
      ].map((group) => ({ ...group, bytes: 0, gzip: 0, br: 0 }));

      for (const asset of outputs) {
        if (!/^assets\/[^/]+\.(?:js|css)$/.test(asset.fileName)) continue;

        const original = Buffer.from(
          asset.type === "chunk" ? asset.code : asset.source
        );
        const gzip = gzipSync(original, { level: 6 });
        const br = brotliCompressSync(original, {
          params: { [constants.BROTLI_PARAM_QUALITY]: 9 },
        });

        for (const row of summaries) {
          if (!row.files.has(asset.fileName)) continue;
          row.bytes += original.length;
          row.gzip += Math.min(original.length, gzip.length);
          row.br += Math.min(original.length, br.length);
        }

        if (gzip.length < original.length)
          await writeFile(join(dir, "gzip", asset.fileName), gzip);
        if (br.length < original.length)
          await writeFile(join(dir, "br", asset.fileName), br);
      }

      for (const row of summaries) {
        this.info(
          row.label +
            ", JS и CSS (байт) — " +
            row.bytes +
            ", gzip " +
            row.gzip +
            ", br " +
            row.br
        );
      }
    },
  };

  return {
    plugin,
    precache: (url: string) => includeInPrecache(url, critical),
  };
}
