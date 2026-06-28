/**
 * token-counter.ts — Approximate token counts using cl100k_base encoding.
 * Mirrors Python context_compiler2/token_counter.py
 *
 * Uses tiktoken (npm) for accurate cl100k counts matching the Python implementation.
 */

import { get_encoding } from 'tiktoken';
import type { Message } from './boilerplate-stripper.js';

const enc = get_encoding('cl100k_base');

/** Count approximate tokens for a string. */
export function countTextTokens(text: string): number {
  return enc.encode(text).length;
}

/** Count approximate tokens across all messages (~4 overhead per message). */
export function countTokens(messages: Message[]): number {
  let total = 0;
  for (const msg of messages) {
    const content = msg.content;
    if (typeof content === 'string') {
      total += enc.encode(content).length;
    } else if (Array.isArray(content)) {
      for (const block of content) {
        if (block.type === 'text' && typeof block.text === 'string') {
          total += enc.encode(block.text).length;
        }
      }
    }
    // ~4 tokens overhead per message (role, separators)
    total += 4;
  }
  return total;
}
