import { trimHistory } from '../src/history-trimmer';
import type { Message } from '../src/boilerplate-stripper';

function makeConversation(turns: number): Message[] {
  const msgs: Message[] = [];
  for (let i = 0; i < turns; i++) {
    msgs.push({ role: 'user', content: `user turn ${i}` });
    msgs.push({ role: 'tool', content: 'x'.repeat(500) });
    msgs.push({ role: 'assistant', content: `assistant turn ${i}` });
  }
  return msgs;
}

describe('trimHistory', () => {
  it('leaves short conversations untouched', () => {
    const msgs = makeConversation(2);
    expect(trimHistory(msgs, 3, 200)).toEqual(msgs);
  });

  it('truncates old tool results beyond recentTurns', () => {
    const msgs = makeConversation(5); // 5 user turns
    const result = trimHistory(msgs, 3, 200);

    // First 2 turns (turns 0 and 1) tool results should be truncated
    const firstToolMsg = result[1];
    expect(typeof firstToolMsg.content).toBe('string');
    expect((firstToolMsg.content as string).length).toBeLessThan(500);
    expect((firstToolMsg.content as string)).toContain('[truncated by CC2]');
  });

  it('does not truncate recent tool results', () => {
    const msgs = makeConversation(5);
    const result = trimHistory(msgs, 3, 200);
    // Last 3 turns should be intact
    const lastToolMsg = result[result.length - 2]; // second-to-last in last turn
    expect((lastToolMsg.content as string).length).toBe(500);
  });

  it('handles empty array', () => {
    expect(trimHistory([], 3, 200)).toEqual([]);
  });
});
