/**
 * mode-detector.ts — Detect Agent vs Ask mode from request headers/body.
 * Mirrors Python context_compiler2/mode_detector.py
 *
 * VS Code sets header `x-github-copilot-chat-mode`:
 *   "immersive"    → agent
 *   "conversation" / absent → ask
 *
 * Fallback: non-empty `tools` array in body → agent.
 */

export type CopilotMode = 'agent' | 'ask';

export function detectMode(
  headers: Record<string, string | string[] | undefined>,
  body: Record<string, unknown>,
): CopilotMode {
  const headerMode = (
    (Array.isArray(headers['x-github-copilot-chat-mode'])
      ? headers['x-github-copilot-chat-mode'][0]
      : headers['x-github-copilot-chat-mode']) ?? ''
  ).toLowerCase();

  if (headerMode === 'immersive') return 'agent';

  const tools = body['tools'];
  if (Array.isArray(tools) && tools.length > 0) return 'agent';

  return 'ask';
}
