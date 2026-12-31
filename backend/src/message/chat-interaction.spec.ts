import { parseChange, parseExtras, toChatMessage } from './chat-interaction';

const first = '62638a56-8169-4bf1-9af7-45aed8fd1700';
const second = 'c25c56a3-c28a-4666-9aa4-a549667b5701';

describe('Действия в диалоге', () => {
  it('принимает обычное сообщение, цитату и подборку из разных фильмов', () => {
    expect(parseExtras({})).toEqual({});
    expect(parseExtras({ replyToId: first })).toEqual({ replyToId: first });
    expect(parseExtras({ pollMovieIds: [first, second] })).toEqual({
      pollMovieIds: [first, second],
    });
  });

  it.each([
    [],
    [first],
    [first, first],
    [first, 'bad'],
    [first, second, first, second],
  ])('отклоняет неверную подборку %#', (...ids: string[]) => {
    expect(parseExtras({ pollMovieIds: ids })).toBeNull();
  });

  it('отклоняет подмену голоса, лишние поля и неверную реакцию', () => {
    expect(parseExtras({ replyToId: 'abc' })).toBeNull();
    expect(
      parseChange({ messageId: first, vote: [second], senderId: first }),
    ).toBeNull();
    expect(
      parseChange({ messageId: first, vote: [second], reaction: null }),
    ).toBeNull();
    expect(parseChange({ messageId: first, reaction: 'html' })).toBeNull();
    expect(parseChange({ messageId: first, vote: [] })).toBeNull();
    expect(parseChange({ messageId: first, reaction: null })).toEqual({
      messageId: first,
      reaction: null,
    });
  });

  it('не показывает чужие варианты до встречного выбора', () => {
    const row = {
      senderId: first,
      receiverId: second,
      senderVotes: [first],
      receiverVotes: [] as string[],
      senderReaction: '🔥',
      receiverReaction: null,
    };
    expect(toChatMessage(row, second)).toEqual({
      senderId: first,
      receiverId: second,
      myVotes: [],
      peerVotes: [],
      peerVoted: true,
      myReaction: null,
      peerReaction: '🔥',
    });
    expect(
      toChatMessage({ ...row, receiverVotes: [second] }, first),
    ).toMatchObject({
      myVotes: [first],
      peerVotes: [second],
      myReaction: '🔥',
    });
  });
});
