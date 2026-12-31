import type { Message } from "@/stores/chat/chatStore";
import type {
  WatchStatus,
  MoviePoster,
  Movie,
} from "@/stores/movies/types/movies.types";
import { parseChatMessageContent } from "@/utils/chatMessageSegments";

export interface ChatFilm {
  id: string;
  title: string;
  poster: MoviePoster | null;
  genres: Movie["genres"];
  averageRating: number | null;
  publishDate: string | null;
  isSerial: boolean;
  messageId: string;
  entry: {
    personalRate: number | null;
    watchStatus: WatchStatus;
    seeLater: boolean;
    updatedAt: string;
  } | null;
}

export const reactions = ["❤️", "🔥", "😂", "😍", "👏", "👍"] as const;

export function grouped(
  first: Message | undefined,
  second: Message | undefined
): boolean {
  if (
    !first ||
    !second ||
    first.senderId !== second.senderId ||
    second.replyToId ||
    first.pollMovieIds?.length ||
    second.pollMovieIds?.length
  )
    return false;

  const delay = Date.parse(second.createdAt) - Date.parse(first.createdAt);

  return delay >= 0 && delay <= 300000;
}

export function sharedChoices(message: Message): string[] | null {
  if (!message.myVotes?.length || !message.peerVotes?.length) return null;

  return message.myVotes.filter((id) => message.peerVotes?.includes(id));
}

export function chatFilmId(url: string): string | null {
  try {
    const parsed = new URL(url, window.location.origin);

    if (parsed.origin !== window.location.origin) return null;

    return /^\/detail\/([\w-]+)\/?$/.exec(parsed.pathname)?.[1] ?? null;
  } catch {
    return null;
  }
}

export function previewText(content: string): string {
  return parseChatMessageContent(content)
    .map((segment) => {
      if (segment.type === "text") return segment.text;
      if (segment.type === "link") return segment.url;

      return "«" + segment.title + "»";
    })
    .join("");
}

export function canSwipeBack(dx: number, dy: number): boolean {
  return dx >= 85 && Math.abs(dy) < 38;
}
