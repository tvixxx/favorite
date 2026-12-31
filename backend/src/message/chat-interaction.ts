import { isUUID } from 'class-validator';

export interface ChatExtras {
  replyToId?: string;
  pollMovieIds?: string[];
}

export type ChatChange = { messageId: string } & (
  | { vote: string[] }
  | { reaction: string | null }
);

function validId(value: unknown): value is string {
  return typeof value === 'string' && isUUID(value, '4');
}

function movieIds(value: unknown, min: number): value is string[] {
  return (
    Array.isArray(value) &&
    value.length >= min &&
    value.length <= 3 &&
    value.every(validId) &&
    new Set(value).size === value.length
  );
}

export function parseExtras(input: {
  replyToId?: unknown;
  pollMovieIds?: unknown;
}): ChatExtras | null {
  const { replyToId, pollMovieIds } = input;
  if (replyToId !== undefined && !validId(replyToId)) return null;
  if (pollMovieIds !== undefined && !movieIds(pollMovieIds, 2)) return null;
  return {
    ...(replyToId ? { replyToId } : {}),
    ...(pollMovieIds ? { pollMovieIds } : {}),
  };
}

export function parseChange(input: unknown): ChatChange | null {
  if (
    !input ||
    typeof input !== 'object' ||
    Object.keys(input).length !== 2 ||
    !('messageId' in input) ||
    !validId(input.messageId)
  )
    return null;
  const { messageId } = input;
  if ('vote' in input && movieIds(input.vote, 1))
    return { messageId, vote: input.vote };
  if (
    'reaction' in input &&
    (input.reaction === null ||
      (typeof input.reaction === 'string' &&
        ['❤️', '🔥', '😂', '😍', '👏', '👍'].includes(input.reaction)))
  ) {
    return { messageId, reaction: input.reaction };
  }
  return null;
}

interface ParticipantState {
  senderId: string;
  receiverId: string;
  senderVotes: string[];
  receiverVotes: string[];
  senderReaction: string | null;
  receiverReaction: string | null;
}

export function toChatMessage<T extends ParticipantState>(
  message: T,
  viewerId: string,
) {
  const {
    senderVotes = [],
    receiverVotes = [],
    senderReaction,
    receiverReaction,
    ...rest
  } = message;
  const mine = viewerId === message.senderId;
  const myVotes = mine ? senderVotes : receiverVotes;
  const peerVotes = mine ? receiverVotes : senderVotes;
  return {
    ...rest,
    myVotes,
    peerVotes: myVotes.length ? peerVotes : [],
    peerVoted: peerVotes.length > 0,
    myReaction: mine ? senderReaction : receiverReaction,
    peerReaction: mine ? receiverReaction : senderReaction,
  };
}
