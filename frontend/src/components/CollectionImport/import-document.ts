import type { ContentKind } from "@/utils/content-kind";

export type FileFormat = "csv" | "json";
export const MAX_BYTES = 2 * 1024 * 1024;

export interface Preview {
  valid: boolean;
  proof: string | null;
  ready: number;
  existing: number;
  errors: number;
  rows: {
    row: number;
    title: string;
    watchStatus: string;
    isFavorite: boolean;
    personalRate: number | null;
    status: "ready" | "exists" | "error";
    issue: string;
    candidates?: {
      id: string;
      title: string;
      isSerial: boolean;
      contentKind?: ContentKind | null;
      year: number | null;
    }[];
  }[];
}

export function validate(format: FileFormat, content: string): void {
  if (!content.trim())
    throw new Error("Выберите файл или вставьте его содержимое");

  const bytes = new TextEncoder().encode(content).length;

  if (bytes > MAX_BYTES) throw new Error("Файл должен быть не больше 2 МиБ");

  const text = content.replace(/^\ufeff/, "");

  if (format === "json") {
    let data: unknown;

    try {
      data = JSON.parse(text);
    } catch {
      throw new Error("Некорректный JSON");
    }

    if (
      !data ||
      typeof data !== "object" ||
      !("version" in data) ||
      (data.version !== 1 && data.version !== 2) ||
      !("movies" in data) ||
      !Array.isArray(data.movies) ||
      data.movies.length < 1 ||
      data.movies.length > (data.version === 2 ? 1000 : 200)
    )
      throw new Error(
        "Ожидается JSON версии 1 (до 200 записей) или 2 (до 1000 записей) с массивом movies"
      );
    if (data.version === 1 && bytes > 32768)
      throw new Error("Файл версии 1 должен быть не больше 32 КБ");
  } else {
    const header = text
      .split(/\r\n|\r|\n/, 1)[0]
      .split(",")
      .map((value) => value.replace(/^"|"$/g, ""));
    const version2 = header.includes("formatVersion");

    if (text.trimEnd().split(/\r\n|\r|\n/).length > (version2 ? 1001 : 201))
      throw new Error(
        version2
          ? "Не более 1000 записей за один импорт"
          : "Не более 200 записей за один импорт"
      );
    if (!version2 && bytes > 32768)
      throw new Error("Старый CSV должен быть не больше 32 КБ");
    if (
      !["title", "isSerial", "watchStatus"].every((key) => header.includes(key))
    )
      throw new Error(
        "В CSV нужны заголовки title,isSerial,watchStatus. Сверьтесь с примером."
      );
  }
}

const movie = {
  title: "Начало",
  isSerial: false,
  year: 2010,
  watchStatus: "COMPLETED",
  isFavorite: true,
  seeLater: false,
  personalRate: 8,
};
const snapshot = {
  ...movie,
  contentKind: "GENERAL",
  currentSeason: null,
  currentEpisode: null,
  addedAt: "2026-01-03T08:00:00Z",
  lastWatchedAt: "2026-01-04T18:00:00Z",
  startedAt: "2026-01-04T16:00:00Z",
  completedAt: "2026-01-04T18:00:00Z",
  droppedAt: null,
};

export function fileExample(format: FileFormat, version: 1 | 2): string {
  const entry = version === 1 ? movie : snapshot;

  if (format === "json")
    return JSON.stringify({ version, movies: [entry] }, null, 2);

  const csv =
    version === 1
      ? movie
      : { formatVersion: 2, ...snapshot, title: "'" + movie.title };

  return [Object.keys(csv).join(","), Object.values(csv).join(","), ""].join(
    "\n"
  );
}
