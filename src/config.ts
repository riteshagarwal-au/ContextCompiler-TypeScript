/**
 * config.ts — runtime configuration via environment variables.
 * Mirrors Python context_compiler2/config.py
 */

export interface Config {
  port: number;
  logLevel: string;
  /** Upstream Copilot Proxy URL (used by the standalone server mode) */
  copilotProxyUrl: string;
  /** Cheap model used for system-prompt section extraction */
  extractionModel: string;
  /** Path to JSONL exchange log */
  exchangesPath: string;
  /** Number of recent turn-pairs to keep during history trimming */
  recentTurns: number;
  /** Max chars to keep from old tool results */
  maxToolChars: number;
}

export const config: Config = {
  port: parseInt(process.env.PORT ?? '8181', 10),
  logLevel: process.env.LOG_LEVEL ?? 'info',
  copilotProxyUrl: process.env.COPILOT_PROXY_URL ?? 'http://localhost:4141',
  extractionModel: process.env.EXTRACTION_MODEL ?? 'claude-haiku-4.5',
  exchangesPath: process.env.EXCHANGES_PATH ?? 'data/cc2_exchanges.jsonl',
  recentTurns: parseInt(process.env.RECENT_TURNS ?? '3', 10),
  maxToolChars: parseInt(process.env.MAX_TOOL_CHARS ?? '200', 10),
};
