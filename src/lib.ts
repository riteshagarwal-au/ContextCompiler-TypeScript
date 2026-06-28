/**
 * lib.ts — Public API barrel for use as a library (e.g. the VS Code extension).
 * This is the entry point declared in package.json "main".
 * The standalone server entry point is src/index.ts.
 */

export { stripMessages, stripUserBoilerplate } from './boilerplate-stripper.js';
export type { Message, ContentBlock } from './boilerplate-stripper.js';

export { detectMode } from './mode-detector.js';
export type { CopilotMode } from './mode-detector.js';

export { trimHistory } from './history-trimmer.js';

export { countTokens, countTextTokens } from './token-counter.js';

export { extract } from './extractor.js';
export type { CallLLM, LLMUsage, ExtractResult, Section } from './extractor.js';

export { runPipeline } from './pipeline.js';
export type { PipelineInput, PipelineResult } from './pipeline.js';

export { record, loadExchanges } from './observability.js';
export type { ExchangeRecord } from './observability.js';

export { computeStats } from './stats.js';
export type { Stats, ModeStats } from './stats.js';

export { config } from './config.js';
export type { Config } from './config.js';
