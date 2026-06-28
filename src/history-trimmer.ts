/**
 * history-trimmer.ts — Truncate old tool results beyond a recent-turns window.
 * Mirrors Python context_compiler2/history_trimmer.py
 */

import type { Message } from './boilerplate-stripper.js';

export function trimHistory(
  messages: Message[],
  recentTurns = 3,
  maxToolChars = 200,
): Message[] {
  if (messages.length === 0) return messages;

  // Find indices of user messages to locate the "recent" boundary
  const userIndices = messages
    .map((m, i) => (m.role === 'user' ? i : -1))
    .filter((i) => i !== -1);

  if (userIndices.length <= recentTurns) return messages;

  const cutoffIdx = userIndices[userIndices.length - recentTurns];

  return messages.map((msg, i) => {
    if (i >= cutoffIdx || msg.role !== 'tool') return msg;

    const content = msg.content;
    if (typeof content === 'string' && content.length > maxToolChars) {
      return { ...msg, content: content.slice(0, maxToolChars) + '\n... [truncated by CC2]' };
    }
    return msg;
  });
}
