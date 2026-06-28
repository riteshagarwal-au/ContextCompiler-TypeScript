/**
 * observability.ts — Append exchange records to a JSONL file.
 * Mirrors Python context_compiler2/observability.py
 */

import * as fs from 'fs';
import * as path from 'path';
import { config } from './config.js';
import type { Message } from './boilerplate-stripper.js';
import type { LLMUsage } from './extractor.js';

export interface ExchangeRecord {
  ts: string;
  mode: string;
  tokensBefore: number;
  tokensAfter: number;
  tokensSaved: number;
  removedSections: string[];
  model: string;
  extractionModel: string;
  extractionUsage: LLMUsage;
  messagesBefore?: Message[];
  messagesAfter?: Message[];
}

/** Append an exchange record to the JSONL log (fire-and-forget, non-blocking). */
export function record(entry: ExchangeRecord): void {
  const line = JSON.stringify({
    ts: entry.ts,
    mode: entry.mode,
    tokens_before: entry.tokensBefore,
    tokens_after: entry.tokensAfter,
    tokens_saved: entry.tokensSaved,
    removed_sections: entry.removedSections,
    model: entry.model,
    extraction_model: entry.extractionModel,
    haiku_input_tokens: entry.extractionUsage.inputTokens,
    haiku_output_tokens: entry.extractionUsage.outputTokens,
    messages_before: entry.messagesBefore ?? [],
    messages_after: entry.messagesAfter ?? [],
  });

  const filePath = config.exchangesPath;
  const dir = path.dirname(filePath);

  setImmediate(() => {
    try {
      if (dir) fs.mkdirSync(dir, { recursive: true });
      fs.appendFileSync(filePath, line + '\n', 'utf8');
    } catch (err) {
      console.warn('[observability] write error:', err);
    }
  });
}

/** Load all exchanges from the JSONL log. */
export function loadExchanges(): ExchangeRecord[] {
  if (!fs.existsSync(config.exchangesPath)) return [];
  const lines = fs.readFileSync(config.exchangesPath, 'utf8').split('\n');
  const result: ExchangeRecord[] = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      const e = JSON.parse(trimmed);
      result.push({
        ts: e.ts,
        mode: e.mode,
        tokensBefore: e.tokens_before,
        tokensAfter: e.tokens_after,
        tokensSaved: e.tokens_saved,
        removedSections: e.removed_sections,
        model: e.model,
        extractionModel: e.extraction_model,
        extractionUsage: { inputTokens: e.haiku_input_tokens, outputTokens: e.haiku_output_tokens },
        messagesBefore: e.messages_before,
        messagesAfter: e.messages_after,
      });
    } catch {
      // skip malformed lines
    }
  }
  return result;
}
