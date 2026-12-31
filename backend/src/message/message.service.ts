import { BadRequestException, Injectable } from '@nestjs/common';
import { isUUID } from 'class-validator';
import { parseCorsOrigins } from '../common/utils/cors-policy';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationType } from '../generated/prisma/enums';
import { readConversation } from '../notification/read-conversation';
import { notificationEvents } from '../notification/notification-events';

import {
  type ChatExtras,
  type ChatChange,
  toChatMessage,
} from './chat-interaction';

const participant = {
  select: { id: true, fullName: true, avatarThumbnailUrl: true },
} as const;
const chatRelations = {
  sender: participant,
  receiver: participant,
  replyTo: { select: { id: true, senderId: true, content: true } },
} as const;
const conversation = (userId: string, peerId: string) => ({
  OR: [
    { senderId: userId, receiverId: peerId },
    { senderId: peerId, receiverId: userId },
  ],
});

@Injectable()
export class MessageService {
  constructor(private readonly prismaService: PrismaService) {}

  public async create(
    senderId: string,
    receiverId: string,
    content: string,
    extras: ChatExtras = {},
  ) {
    return this.prismaService.$transaction(async (tx) => {
      if (
        extras.replyToId &&
        !(await tx.message.findFirst({
          where: {
            id: extras.replyToId,
            ...conversation(senderId, receiverId),
          },
          select: { id: true },
        }))
      )
        throw new BadRequestException('Недоступная цитата');
      const ids = extras.pollMovieIds;
      if (
        ids &&
        (await tx.userMovie.count({
          where: { userId: senderId, movieId: { in: ids } },
        })) !== ids.length
      )
        throw new BadRequestException('Выберите фильмы из своей коллекции');
      const message = await tx.message.create({
        data: {
          senderId,
          receiverId,
          content,
          replyToId: extras.replyToId,
          pollMovieIds: ids,
        },
        include: chatRelations,
      });
      const notification = await tx.notification.create({
        data: {
          userId: receiverId,
          type: NotificationType.CHAT_MESSAGE,
          actorId: senderId,
          actorName: message.sender.fullName,
          payload: {
            messageId: message.id,
            senderId,
            senderName: message.sender.fullName,
            preview: content.slice(0, 200),
          },
        },
      });

      return { message: toChatMessage(message, senderId), notification };
    });
  }

  public async change(userId: string, action: ChatChange) {
    const row = await this.prismaService.message.findFirst({
      where: {
        id: action.messageId,
        OR: [{ senderId: userId }, { receiverId: userId }],
      },
      select: { senderId: true, receiverId: true, pollMovieIds: true },
    });
    if (!row) return null;
    const sender = row.senderId === userId;
    if (
      'vote' in action &&
      action.vote.some((movieId) => !row.pollMovieIds.includes(movieId))
    )
      return null;
    const data =
      'vote' in action
        ? sender
          ? { senderVotes: action.vote }
          : { receiverVotes: action.vote }
        : sender
          ? { senderReaction: action.reaction }
          : { receiverReaction: action.reaction };
    // Each participant owns separate columns. Concurrent votes never replace the other side.
    return this.prismaService.message.update({
      where: {
        id: action.messageId,
        senderId: row.senderId,
        receiverId: row.receiverId,
      },
      data: { ...data, interactionVersion: { increment: 1 } },
      include: chatRelations,
    });
  }

  public async canType(userId: string, peerId: string): Promise<boolean> {
    const existing = await this.prismaService.message.findFirst({
      where: conversation(userId, peerId),
      select: { id: true },
    });
    if (existing) return true;
    return !!(await this.prismaService.friendship.findFirst({
      where: {
        type: 'FRIEND_REQUEST',
        status: 'ACCEPTED',
        OR: [
          { requesterId: userId, addresseeId: peerId },
          { requesterId: peerId, addresseeId: userId },
        ],
      },
      select: { id: true },
    }));
  }

  async getConversations(userId: string) {
    const latestIds = await this.prismaService.$queryRaw<Array<{ id: string }>>`
      SELECT DISTINCT ON (peer_id) id
      FROM (
        SELECT id, created_at,
          CASE WHEN sender_id = ${userId} THEN receiver_id ELSE sender_id END AS peer_id
        FROM messages
        WHERE (sender_id = ${userId} OR receiver_id = ${userId})
          AND sender_id <> receiver_id
      ) AS conversations
      ORDER BY peer_id, created_at DESC, id DESC
    `;
    const messages = await this.prismaService.message.findMany({
      where: {
        id: { in: latestIds.map((row) => row.id) },
      },
      orderBy: {
        createdAt: 'desc',
      },
      include: { sender: participant, receiver: participant },
      omit: {
        senderVotes: true,
        receiverVotes: true,
        senderReaction: true,
        receiverReaction: true,
      },
    });

    const latestByPeer = new Map<string, (typeof messages)[number]>();

    for (const message of messages) {
      const peerId =
        message.senderId === userId ? message.receiverId : message.senderId;

      if (!peerId || peerId === userId) {
        continue;
      }

      if (!latestByPeer.has(peerId)) {
        latestByPeer.set(peerId, message);
      }
    }

    const result: Array<{
      otherUser: {
        id: string;
        fullName: string;
      };
      lastMessage: (typeof messages)[number];
      unreadCount: number;
      firstUnreadId: string | null;
    }> = [];

    // Граница нужна до отметки о прочтении, даже если она за пределами последней страницы.
    const unreadGroups = await this.prismaService.$queryRaw<
      Array<{ senderId: string; firstUnreadId: string; unreadCount: number }>
    >`
      SELECT DISTINCT ON (sender_id) sender_id AS "senderId", id AS "firstUnreadId",
        (COUNT(*) OVER (PARTITION BY sender_id))::int AS "unreadCount"
      FROM messages
      WHERE receiver_id = ${userId} AND NOT is_read
      ORDER BY sender_id, created_at, id
    `;
    const unreadByPeer = new Map(
      unreadGroups.map((group) => [group.senderId, group]),
    );

    for (const [peerId, lastMessage] of latestByPeer) {
      const otherUser =
        lastMessage.senderId === userId
          ? lastMessage.receiver
          : lastMessage.sender;

      if (!otherUser || otherUser.id !== peerId) {
        continue;
      }

      const unread = unreadByPeer.get(peerId);
      result.push({
        otherUser,
        lastMessage,
        unreadCount: unread?.unreadCount ?? 0,
        firstUnreadId: unread?.firstUnreadId ?? null,
      });
    }

    result.sort(
      (a, b) =>
        new Date(b.lastMessage.createdAt).getTime() -
        new Date(a.lastMessage.createdAt).getTime(),
    );

    return result;
  }

  public async getFilms(userId: string, peerId: string) {
    const origins = new Set(
      parseCorsOrigins(process.env.CORS_ORIGINS ?? process.env.FRONTEND_ORIGIN),
    );
    const links = await this.prismaService.message.findMany({
      where: {
        AND: [
          conversation(userId, peerId),
          {
            OR: [
              { pollMovieIds: { isEmpty: false } },
              { content: { contains: '/detail/' } },
            ],
          },
        ],
      },
      select: { id: true, content: true, pollMovieIds: true },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    const recent = new Map<string, string>();
    for (const row of links) {
      const ids = [...row.pollMovieIds];
      for (const match of row.content.matchAll(/https?:\/\/[^\s<>"']+/gi)) {
        if (!URL.canParse(match[0])) continue;
        const url = new URL(match[0]);
        const id = /^\/detail\/([\w-]+)\/?$/.exec(url.pathname)?.[1];
        if (id && origins.has(url.origin)) ids.push(id);
      }
      for (const id of ids) if (!recent.has(id)) recent.set(id, row.id);
    }
    if (!recent.size) return [];
    const films = await this.prismaService.movie.findMany({
      where: { id: { in: [...recent.keys()] } },
      select: {
        id: true,
        title: true,
        genres: true,
        publishDate: true,
        isSerial: true,
        poster: { select: { url: true, thumbnailUrl: true } },
        userMovies: {
          where: { userId },
          select: {
            personalRate: true,
            seeLater: true,
            watchStatus: true,
            updatedAt: true,
          },
        },
      },
    });
    const ratings = await this.prismaService.review.groupBy({
      by: ['movieId'],
      where: { movieId: { in: films.map((film) => film.id) }, hiddenAt: null },
      _avg: { rate: true },
    });
    const averages = new Map(
      ratings.map((row) => [row.movieId, row._avg.rate]),
    );
    const byId = new Map(
      films.map(({ userMovies, ...movie }) => [
        movie.id,
        {
          ...movie,
          averageRating: averages.get(movie.id) ?? null,
          entry: userMovies[0] ?? null,
        },
      ]),
    );
    return [...recent].flatMap(([id, messageId]) => {
      const movie = byId.get(id);
      return movie ? [{ ...movie, messageId }] : [];
    });
  }

  public async getMessages(
    userId: string,
    otherUserId: string,
    limit = 50,
    before?: string,
  ) {
    const where = conversation(userId, otherUserId);
    if (
      before !== undefined &&
      (!isUUID(before, '4') ||
        !(await this.prismaService.message.findFirst({
          where: { ...where, id: before },
          select: { id: true },
        })))
    )
      throw new BadRequestException('Недоступная граница переписки');
    const messages = await this.prismaService.message.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      ...(before ? { cursor: { id: before }, skip: 1 } : {}),
      take: limit,
      include: chatRelations,
    });
    return messages.reverse().map((row) => toChatMessage(row, userId));
  }

  async markConversationAsRead(userId: string, otherUserId: string) {
    const through = new Date();
    await this.prismaService.$transaction((tx) =>
      readConversation(tx, userId, otherUserId, through),
    );
    notificationEvents.emit('changed', userId);
    notificationEvents.emit('conversation-read', {
      userId,
      actorId: otherUserId,
      through: through.toISOString(),
    });
  }

  async getUnreadCount(userId: string) {
    return this.prismaService.message.count({
      where: {
        receiverId: userId,
        isRead: false,
      },
    });
  }
}
