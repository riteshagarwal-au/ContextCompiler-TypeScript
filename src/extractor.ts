/**
 * extractor.ts — LLM-based system-prompt section filter for Agent mode.
 * Mirrors Python context_compiler2/extractor.py
 *
 * Strategy:
 *  1. Parse system prompt into labelled sections (skills, agents, tool-instructions, vscode blocks)
 *  2. Send compact section index + user query to a cheap model
 *  3. Model returns JSON array of section keys to KEEP
 *  4. Surgically remove everything else in code
 *
 * In standalone server mode, the model call goes to the upstream Copilot Proxy.
 * In extension mode, the caller supplies a `callLLM` function backed by vscode.lm.
 */

import type { Message } from './boilerplate-stripper.js';

// ── Regex parsers ────────────────────────────────────────────────────────────

const SKILL_RE = /<skill>([\s\S]*?)<\/skill>/gi;
const AGENT_RE = /<agent>([\s\S]*?)<\/agent>/gi;
const COND_RE = /<instruction\s+[^>]+>([\s\S]*?)<\/instruction>/gi;
const NAME_RE = /<name>(.*?)<\/name>/i;
const DESC_RE = /<description>([\s\S]*?)<\/description>/i;
const PREFIX_RE = /forToolsWithPrefix=["']([^"']+)["']/i;

const VSCODE_BLOCKS = [
  'instructions',
  'securityRequirements',
  'operationalSafety',
  'implementationDiscipline',
  'parallelizationStrategy',
  'taskTracking',
  'toolUseInstructions',
  'communicationStyle',
  'memoryInstructions',
  'notebookInstructions',
  'outputFormatting',
];

const SELECTION_SYSTEM = `You are a context extraction engine. Your goal is to minimize tokens sent to a downstream LLM while preserving everything it genuinely needs to handle the user's request correctly.

Process:
1. Analyse the user's intent from their message.
2. For each available section key, ask: "Would the downstream LLM produce a worse or incorrect response if this section were absent?"
3. Keep a section only if its absence would meaningfully degrade the response. Drop it if it is irrelevant to the request.

Section key meanings (use these to reason, not as rigid rules):
- skill:NAME — a named skill/workflow the agent can invoke
- agent:NAME — a named subagent the agent can run
- tool:PREFIX — conditional instructions for a specific tool namespace
- vscode:instructions — general agent behaviour (how to approach tasks, use tools, handle ambiguity)
- vscode:securityRequirements — OWASP and security-related coding constraints
- vscode:operationalSafety — guards around destructive operations (delete, push, reset)
- vscode:implementationDiscipline — code style and engineering discipline rules
- vscode:parallelizationStrategy — guidance on parallelising tool calls
- vscode:taskTracking — guidance on tracking multi-step tasks with a todo list
- vscode:toolUseInstructions — how to correctly invoke the available tools
- vscode:communicationStyle — tone and response formatting preferences
- vscode:memoryInstructions — how to read/write the agent's memory files
- vscode:notebookInstructions — Jupyter notebook-specific instructions
- vscode:outputFormatting — markdown, math, diagram rendering rules

Return a JSON array of the section keys to KEEP.
Only include keys from the provided available-keys list.
Return ONLY the JSON array — no explanation, no markdown.`;

// ── Types ────────────────────────────────────────────────────────────────────

export type Section = { key: string; block: string; label: string };

export type LLMUsage = { inputTokens: number; outputTokens: number };

export type ExtractResult = {
  messages: Message[];
  removedSections: string[];
  usage: LLMUsage;
};

/**
 * Caller-supplied function to invoke a cheap LLM for section selection.
 * Returns the raw text response and token usage.
 */
export type CallLLM = (
  systemPrompt: string,
  userPrompt: string,
) => Promise<{ text: string; usage: LLMUsage }>;

// ── Helpers ──────────────────────────────────────────────────────────────────

function parseSections(systemText: string): Section[] {
  const sections: Section[] = [];

  let m: RegExpExecArray | null;

  // Skills
  const skillRe = new RegExp(SKILL_RE.source, SKILL_RE.flags);
  while ((m = skillRe.exec(systemText)) !== null) {
    const block = m[0];
    const name = NAME_RE.exec(block)?.[1]?.trim() ?? 'unknown';
    const desc = (DESC_RE.exec(block)?.[1]?.trim() ?? '').slice(0, 200).replace(/\n/g, ' ');
    sections.push({ key: `skill:${name}`, block, label: `skill:${name} — ${desc}` });
  }

  // Agents
  const agentRe = new RegExp(AGENT_RE.source, AGENT_RE.flags);
  while ((m = agentRe.exec(systemText)) !== null) {
    const block = m[0];
    const name = NAME_RE.exec(block)?.[1]?.trim() ?? 'unknown';
    const desc = (DESC_RE.exec(block)?.[1]?.trim() ?? '').slice(0, 200).replace(/\n/g, ' ');
    sections.push({ key: `agent:${name}`, block, label: `agent:${name} — ${desc}` });
  }

  // Conditional tool instructions
  const condRe = new RegExp(COND_RE.source, COND_RE.flags);
  while ((m = condRe.exec(systemText)) !== null) {
    const block = m[0];
    const prefix = PREFIX_RE.exec(block)?.[1] ?? 'unknown';
    const key = `tool:${prefix}`;
    sections.push({ key, block, label: `${key} — conditional instructions` });
  }

  // VS Code behavioral blocks
  for (const tag of VSCODE_BLOCKS) {
    const re = new RegExp(`(<${tag}>\\s*[\\s\\S]*?<\\/${tag}>)`, 'gi');
    while ((m = re.exec(systemText)) !== null) {
      const block = m[1];
      sections.push({
        key: `vscode:${tag}`,
        block,
        label: `vscode:${tag} — behavioral instructions`,
      });
    }
  }

  return sections;
}

function getSystemText(messages: Message[]): { text: string; index: number } {
  for (let i = 0; i < messages.length; i++) {
    const msg = messages[i];
    if (msg.role === 'system') {
      const content = msg.content;
      if (typeof content === 'string') return { text: content, index: i };
      if (Array.isArray(content) && content.length > 0) {
        return { text: content[0].text ?? '', index: i };
      }
    }
  }
  return { text: '', index: -1 };
}

function getLastUserQuery(messages: Message[]): string {
  for (let i = messages.length - 1; i >= 0; i--) {
    const msg = messages[i];
    if (msg.role === 'user') {
      const content = msg.content;
      if (typeof content === 'string') return content.slice(0, 800);
      if (Array.isArray(content)) {
        for (const part of content) {
          if (part.type === 'text' && typeof part.text === 'string') {
            return part.text.slice(0, 800);
          }
        }
      }
    }
  }
  return '';
}

function parseKeepList(raw: string): Set<string> {
  let cleaned = raw.trim();
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```[a-z]*\n?/, '').replace(/\n?```$/, '');
  }
  const parsed = JSON.parse(cleaned);
  if (!Array.isArray(parsed)) throw new Error('Expected JSON array');
  return new Set(parsed as string[]);
}

// ── Main export ───────────────────────────────────────────────────────────────

/**
 * Extract irrelevant sections from the system prompt using a cheap LLM call.
 * Falls back to returning the original messages on any error.
 */
export async function extract(
  messages: Message[],
  callLLM: CallLLM,
): Promise<ExtractResult> {
  const { text: systemText, index: sysIdx } = getSystemText(messages);
  const userQuery = getLastUserQuery(messages);

  if (!systemText || !userQuery) {
    return { messages, removedSections: [], usage: { inputTokens: 0, outputTokens: 0 } };
  }

  const sections = parseSections(systemText);
  if (sections.length === 0) {
    return { messages, removedSections: [], usage: { inputTokens: 0, outputTokens: 0 } };
  }

  const keyIndex = sections.map((s) => s.key).join('\n');
  const userPrompt =
    `Full system prompt:\n\n${systemText}\n\n` +
    `---\nUser request: "${userQuery}"\n\n` +
    `Available section keys:\n${keyIndex}\n\n` +
    `Return JSON array of keys to KEEP.`;

  let keep: Set<string>;
  let usage: LLMUsage;

  try {
    const result = await callLLM(SELECTION_SYSTEM, userPrompt);
    keep = parseKeepList(result.text);
    usage = result.usage;
  } catch (err) {
    console.warn('[extractor] LLM call failed, returning original messages:', err);
    return { messages, removedSections: [], usage: { inputTokens: 0, outputTokens: 0 } };
  }

  // Surgically remove sections NOT in the keep set
  let cleanedSystem = systemText;
  const removed: string[] = [];

  for (const { key, block } of sections) {
    if (!keep.has(key)) {
      cleanedSystem = cleanedSystem.replace(block, '');
      removed.push(key);
    }
  }

  if (removed.length === 0) {
    return { messages, removedSections: [], usage };
  }

  const cleaned = [...messages];
  const sysMsg = { ...cleaned[sysIdx] };
  if (typeof sysMsg.content === 'string') {
    sysMsg.content = cleanedSystem;
  } else {
    sysMsg.content = [{ type: 'text', text: cleanedSystem }];
  }
  cleaned[sysIdx] = sysMsg as Message;

  return { messages: cleaned, removedSections: removed, usage };
}
