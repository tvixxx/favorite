import { io, type Socket } from '../../frontend/node_modules/socket.io-client';
import { performanceFixture } from './performance-fixture';
import { MessageService } from '../src/message/message.service';
import { setTimeout as delay } from 'node:timers/promises';

let fixture: Awaited<ReturnType<typeof performanceFixture>>;
let base: string;
const sockets: Socket[] = [];

function event(socket: Socket, name: string): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(name, receive);
      reject(new Error('Не получено событие ' + name));
    }, 5000);
    const receive = (value: unknown): void => {
      clearTimeout(timer);
      resolve(value);
    };
    socket.once(name, receive);
  });
}

async function connect(index: number) {
  const socket = io(base + '/chat', {
    autoConnect: false,
    auth: { token: fixture.tokens[index] },
    extraHeaders: { Origin: 'http://127.0.0.1:8096' },
    transports: ['websocket'],
  });
  sockets.push(socket);
  const snapshot = event(socket, 'presence:snapshot');
  socket.connect();
  return { socket, online: await snapshot };
}

async function mutate(
  index: number,
  path: string,
  method: string,
  body?: unknown,
) {
  const response = await fetch(base + path, {
    method,
    headers: {
      Authorization: 'Bearer ' + fixture.tokens[index],
      'Content-Type': 'application/json',
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  expect(response.status).toBeLessThan(300);
  return (await response.json()) as { id: string };
}

beforeAll(async () => {
  fixture = await performanceFixture();
  await fixture.app.listen(0, '127.0.0.1');
  base = await fixture.app.getUrl();
}, 30000);
afterEach(async () => {
  for (const socket of sockets.splice(0)) socket.disconnect();
  for (let attempt = 0; attempt < 100; attempt++) {
    if (
      (await fixture.db.prisma.userStatus.count({
        where: { isOnline: true },
      })) === 0
    )
      return;
    await delay(20);
  }
  expect(
    await fixture.db.prisma.userStatus.count({ where: { isOnline: true } }),
  ).toBe(0);
});

afterAll(async () => {
  for (const socket of sockets) socket.disconnect();
  await fixture?.close();
});

describe('Настоящие соединения чата и повторные заявки', () => {
  it('находит первое непрочитанное за пределами последней страницы, в том числе при одинаковом времени', async () => {
    const [owner, peer, other] = fixture.users.slice(31, 34);
    const service = fixture.app.get(MessageService);
    const createdAt = new Date('2026-01-01T10:00:00Z');
    const incoming = {
      senderId: peer,
      receiverId: owner,
      createdAt,
      content: 'Привет',
    };
    const ids = Array.from(
      { length: 51 },
      (_, n) => '00000000-0000-4000-8000-' + String(n + 1).padStart(12, '0'),
    );
    await fixture.db.prisma.message.createMany({
      data: [
        ...ids.map((id) => ({ ...incoming, id })),
        { ...incoming, isRead: true, createdAt: new Date(0) },
        { ...incoming, senderId: owner, receiverId: peer },
        { ...incoming, senderId: other, createdAt: new Date(0) },
      ],
    });
    const dialog = async () =>
      (await service.getConversations(owner)).find(
        (item) => item.otherUser.id === peer,
      );
    expect(await dialog()).toMatchObject({
      unreadCount: 51,
      firstUnreadId: ids[0],
    });
    expect(
      (await service.getMessages(owner, peer)).map((row) => row.id),
    ).not.toContain(ids[0]);
    await service.markConversationAsRead(owner, peer);
    expect(await dialog()).toMatchObject({
      unreadCount: 0,
      firstUnreadId: null,
    });
  });

  it('синхронизирует подборку, ответы и реакции только между участниками', async () => {
    const { users, movies } = fixture;
    const a = (await connect(4)).socket;
    const b = (await connect(5)).socket;
    const outsider = (await connect(6)).socket;
    const send = async (socket: Socket, type: string, data: object) =>
      socket.timeout(5000).emitWithAck(type, data) as Promise<
        Record<string, unknown>
      >;
    const pollMovieIds = movies.slice(0, 3);
    const received = event(b, 'message:received');
    const poll = await send(a, 'message:send', {
      receiverId: users[5],
      content: 'Выбираем вместе',
      pollMovieIds,
    });
    expect(await received).toMatchObject({ id: poll.id, pollMovieIds });
    const messageId = poll.id;
    const change = (socket: Socket, action: object) =>
      send(socket, 'message:change', { messageId, ...action });
    expect(await change(outsider, { reaction: '🔥' })).toHaveProperty('error');
    expect(await change(a, { vote: [movies[3]] })).toHaveProperty('error');
    expect(
      await send(a, 'message:send', {
        receiverId: users[5],
        content: 'Подборка',
        pollMovieIds: [movies[3], movies[251]],
      }),
    ).toHaveProperty('error');
    expect(
      await send(a, 'message:send', {
        receiverId: users[6],
        content: 'Чужая цитата',
        replyToId: messageId,
      }),
    ).toHaveProperty('error');
    const first = event(b, 'message:changed');
    await change(a, { vote: [movies[0], movies[2]] });
    expect(await first).toMatchObject({ peerVoted: true, peerVotes: [] });
    const result = event(a, 'message:changed');
    await change(b, { vote: [movies[2]] });
    expect(await result).toMatchObject({
      myVotes: [movies[0], movies[2]],
      peerVotes: [movies[2]],
    });
    await Promise.all([
      change(a, { reaction: '🔥' }),
      change(b, { reaction: '❤️' }),
    ]);
    const reply = await send(b, 'message:send', {
      receiverId: users[4],
      content: 'Давай!',
      replyToId: messageId,
    });
    expect(reply.replyTo).toMatchObject({ id: messageId, senderId: users[4] });
    const history = await fixture.app
      .get(MessageService)
      .getMessages(users[4], users[5]);
    const restored = history.find((m) => m.id === messageId);
    expect(restored).toMatchObject({
      myReaction: '🔥',
      peerReaction: '❤️',
      myVotes: [movies[0], movies[2]],
      peerVotes: [movies[2]],
    });
    expect(restored).not.toHaveProperty('receiverVotes');
    expect(await change(a, { reaction: null })).toMatchObject({
      myReaction: null,
      peerReaction: '❤️',
    });
    const typing = event(b, 'message:typing');
    a.emit('message:typing', { receiverId: users[5], active: true });
    expect(await typing).toEqual({ senderId: users[4], active: true });
  });

  it('показывает старые рекомендации один раз и только с личной оценкой читателя', async () => {
    const service = fixture.app.get(MessageService);
    const [owner, peer, other] = fixture.users.slice(22, 25);
    const [film, external] = fixture.movies;
    const link = 'http://127.0.0.1:8096/detail/' + film;
    await service.create(peer, owner, '«Фильм» ' + link);
    const newest = await service.create(
      owner,
      peer,
      '«Фильм» ' + link + '?shareTitle=Test',
    );
    await service.create(
      peer,
      owner,
      '«Чужой» https://external.test/detail/' + external,
    );
    await service.create(
      owner,
      other,
      '«Другое» http://127.0.0.1:8096/detail/' + external,
    );
    await fixture.db.prisma.userMovie.update({
      where: { userId_movieId: { userId: owner, movieId: film } },
      data: { personalRate: 7 },
    });
    const recent = await service.getMessages(owner, peer, 1);
    const earlier = await service.getMessages(owner, peer, 1, recent[0].id);
    expect(earlier[0].id).toBe(newest.message.id);
    expect(await service.getFilms(owner, peer)).toMatchObject([
      { id: film, messageId: newest.message.id, entry: { personalRate: 7 } },
    ]);
    expect(await service.getFilms(other, peer)).toEqual([]);
  });

  it('не раскрывает почту через сообщения и список диалогов', async () => {
    const sender = fixture.users[18];
    const receiver = fixture.users[20];
    const created = await fixture.app
      .get(MessageService)
      .create(sender, receiver, 'Проверка приватности');
    expect(created.message.sender).not.toHaveProperty('email');
    expect(created.message.receiver).not.toHaveProperty('email');
    for (const path of [
      `/users/${sender}/messages/${receiver}`,
      `/users/${sender}/messages/conversations`,
    ]) {
      const response = await fetch(base + path, {
        headers: { Authorization: 'Bearer ' + fixture.tokens[18] },
      });
      expect(response.status).toBe(200);
      const body: unknown = await response.json();
      expect(JSON.stringify(body)).not.toContain('email');
      expect(JSON.stringify(body)).toContain('Проверка приватности');
    }
  });

  it('отклоняет подмену отправителя, лишние поля и инъекции без создания связей', async () => {
    const owner = fixture.users[10];
    const target = fixture.users[12];
    const count = await fixture.db.prisma.friendship.count({});
    const post = (path: string, body: unknown, token?: string) =>
      fetch(base + path, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: 'Bearer ' + token } : {}),
        },
        body: JSON.stringify(body),
      });
    const path = `/users/${owner}/friends/request`;
    const valid = { addresseeId: target, type: 'FRIEND_REQUEST' };
    expect((await post(path, valid)).status).toBe(401);
    expect(
      (
        await post(
          `/users/${target}/friends/request`,
          valid,
          fixture.tokens[10],
        )
      ).status,
    ).toBe(400);
    for (const body of [
      { ...valid, requesterId: target },
      { ...valid, status: 'ACCEPTED', role: 'ADMIN' },
      { ...valid, addresseeId: "' OR 1=1; DROP TABLE users;--" },
      { ...valid, addresseeId: { not: owner } },
      { ...valid, type: '<script>alert(1)</script>' },
    ])
      expect((await post(path, body, fixture.tokens[10])).status).toBe(400);
    expect(await fixture.db.prisma.friendship.count({})).toBe(count);
    const found = await fetch(
      base +
        '/users/search?' +
        new URLSearchParams({ query: "' OR 1=1;--" }).toString(),
      { headers: { Authorization: 'Bearer ' + fixture.tokens[10] } },
    );
    expect(found.status).toBe(200);
    expect(await found.json()).toEqual([]);
    expect(await fixture.db.prisma.user.count({})).toBe(100);
  });

  it('создаёт одну заявку и одно уведомление при одновременной отправке', async () => {
    const sender = fixture.users[14];
    const target = fixture.users[16];
    const responses = await Promise.all(
      Array.from({ length: 4 }, () =>
        fetch(`${base}/users/${sender}/friends/request`, {
          method: 'POST',
          headers: {
            Authorization: 'Bearer ' + fixture.tokens[14],
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ addresseeId: target, type: 'FRIEND_REQUEST' }),
        }),
      ),
    );
    expect(responses.map((r) => r.status).sort()).toEqual([201, 409, 409, 409]);
    const created = (await responses
      .find((response) => response.status === 201)!
      .json()) as { id: string };
    for (const [method, suffix] of [
      ['PATCH', '/accept'],
      ['PATCH', '/reject'],
      ['DELETE', ''],
    ]) {
      const forbidden = await fetch(
        `${base}/users/${fixture.users[11]}/friends/${created.id}${suffix}`,
        {
          method,
          headers: { Authorization: 'Bearer ' + fixture.tokens[11] },
        },
      );
      expect(forbidden.status).toBe(409);
    }
    expect(
      await fixture.db.prisma.friendship.findUnique({
        where: { id: created.id },
        select: { status: true },
      }),
    ).toEqual({ status: 'PENDING' });
    expect(
      await fixture.db.prisma.friendship.count({
        where: { requesterId: sender, addresseeId: target },
      }),
    ).toBe(1);
    expect(
      await fixture.db.prisma.notification.count({
        where: { userId: target, type: 'FRIEND_REQUEST' },
      }),
    ).toBe(1);
  });

  it('передаёт присутствие новому устройству, сохраняет его при закрытии одной вкладки и возвращает пропущенное сообщение', async () => {
    const alice = await connect(0);
    expect(alice.online).toEqual([]);
    const appeared = event(alice.socket, 'user:online');
    const bob = await connect(1);
    expect(bob.online).toContain(fixture.users[0]);
    expect(await appeared).toEqual({ userId: fixture.users[1] });
    const secondBob = await connect(1);
    expect(secondBob.online).toContain(fixture.users[0]);
    bob.socket.disconnect();
    alice.socket.disconnect();

    const saved = await new Promise<{ id: string }>((resolve, reject) => {
      secondBob.socket.timeout(5000).emit(
        'message:send',
        {
          receiverId: fixture.users[0],
          content: 'Сообщение во время отсутствия',
        },
        (error: Error | null, value: { id: string }) =>
          error ? reject(error) : resolve(value),
      );
    });
    expect(saved.id).toBeTruthy();
    expect(
      (
        await fixture.db.prisma.userStatus.findUnique({
          where: { userId: fixture.users[1] },
        })
      )?.isOnline,
    ).toBe(true);
    const returned = await connect(0);
    expect(returned.online).toContain(fixture.users[1]);
    const response = await fetch(
      `${base}/users/${fixture.users[0]}/messages/${fixture.users[1]}`,
      {
        headers: { Authorization: 'Bearer ' + fixture.tokens[0] },
      },
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: saved.id,
          content: 'Сообщение во время отсутствия',
        }),
      ]),
    );
  });

  it('доставляет отказ и повторную заявку вместе с событием обновления списка', async () => {
    const sender = await connect(0);
    const receiver = await connect(2);
    const firstNotice = event(receiver.socket, 'notification:new');
    const firstChange = event(receiver.socket, 'friendship:changed');
    const relation = await mutate(
      0,
      `/users/${fixture.users[0]}/friends/request`,
      'POST',
      { addresseeId: fixture.users[2], type: 'FRIEND_REQUEST' },
    );
    expect(await firstNotice).toMatchObject({ type: 'FRIEND_REQUEST' });
    await firstChange;
    const rejection = event(sender.socket, 'notification:new');
    await mutate(
      2,
      `/users/${fixture.users[2]}/friends/${relation.id}/reject`,
      'PATCH',
    );
    expect(await rejection).toMatchObject({ type: 'FRIEND_REJECTED' });
    expect(
      await fixture.db.prisma.notification.count({
        where: {
          userId: fixture.users[2],
          type: 'FRIEND_REQUEST',
          readAt: null,
        },
      }),
    ).toBe(0);
    const repeatedNotice = event(receiver.socket, 'notification:new');
    const repeatedChange = event(receiver.socket, 'friendship:changed');
    const repeated = await mutate(
      0,
      `/users/${fixture.users[0]}/friends/request`,
      'POST',
      { addresseeId: fixture.users[2], type: 'FRIEND_REQUEST' },
    );
    expect(repeated.id).toBe(relation.id);
    expect(await repeatedNotice).toMatchObject({ type: 'FRIEND_REQUEST' });
    await repeatedChange;
  });
});
