/**
 * pipeline.ts — Orchestrates all CC2 pipeline steps in order.
 * Used by both the standalone server and the VS Code extension.
 *
 * Pipeline:
 *  1. Boilerplate strip (always, free)
 *  2. Mode detection
 *  3. [agent only] Haiku section extraction
 *  4. [agent only] History trimming
 */

import { stripMessages } from './boilerplate-stripper.js';
import { detectMode, type CopilotMode } from './mode-detector.js';
import { trimHistory } from './history-trimmer.js';
import { extract, type CallLLM, type LLMUsage } from './extractor.js';
import { countTokens } from './token-counter.js';
import type { Message } from './boilerplate-stripper.js';

export interface PipelineInput {
  messages: Message[];
  headers: Record<string, string | string[] | undefined>;
  body: Record<string, unknown>;
  callLLM: CallLLM;
  recentTurns?: number;
  maxToolChars?: number;
}

export interface PipelineResult {
  messages: Message[];
  mode: CopilotMode;
  tokensBefore: number;
  tokensAfter: number;
  removedSections: string[];
  extractionUsage: LLMUsage;
}

export async function runPipeline(input: PipelineInput): Promise<PipelineResult> {
  const { messages, headers, body, callLLM, recentTurns = 3, maxToolChars = 200 } = input;

  const tokensBefore = countTokens(messages);

  // Step 1: Boilerplate strip (always)
  let processed = stripMessages(messages);

  // Step 2: Mode detection
  const mode = detectMode(headers, body);

  let removedSections: string[] = [];
  let extractionUsage: LLMUsage = { inputTokens: 0, outputTokens: 0 };

  if (mode === 'agent') {
    // Step 3: Section extraction
    const extractResult = await extract(processed, callLLM);
    processed = extractResult.messages;
    removedSections = extractResult.removedSections;
    extractionUsage = extractResult.usage;

    // Step 4: History trimming
    processed = trimHistory(processed, recentTurns, maxToolChars);
  }

  const tokensAfter = countTokens(processed);

  return { messages: processed, mode, tokensBefore, tokensAfter, removedSections, extractionUsage };
}
