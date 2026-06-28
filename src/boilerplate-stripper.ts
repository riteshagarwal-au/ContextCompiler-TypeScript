/**
 * boilerplate-stripper.ts — Regex-based removal of VS Code injected XML blocks.
 * Mirrors Python context_compiler2/boilerplate_stripper.py
 *
 * Always stripped (zero LLM cost):
 *   <environment_info>, <reminderInstructions>, <context>, <editorContext>, <workspace_info>
 *
 * Never stripped:
 *   <attachments>, <conversation-summary>
 */

export type Message = {
  role: string;
  content: string | ContentBlock[];
  [key: string]: unknown;
};

export type ContentBlock = {
  type: string;
  text?: string;
  [key: string]: unknown;
};

const STRIP_TAGS = [
  'environment_info',
  'reminderInstructions',
  'context',
  'editorContext',
  'workspace_info',
];

const STRIP_PATTERN = new RegExp(
  `<(?:${STRIP_TAGS.join('|')})[\\s\\S]*?</(?:${STRIP_TAGS.join('|')})>`,
  'gi',
);

/** Remove boilerplate XML blocks from a single text string. */
export function stripUserBoilerplate(text: string): string {
  let cleaned = text.replace(STRIP_PATTERN, '');
  // Collapse excessive blank lines left behind
  cleaned = cleaned.replace(/\n{3,}/g, '\n\n');
  return cleaned.trim();
}

/** Strip boilerplate from all USER messages. System/assistant messages are untouched. */
export function stripMessages(messages: Message[]): Message[] {
  return messages.map((msg) => {
    if (msg.role !== 'user') return msg;

    const content = msg.content;

    if (typeof content === 'string') {
      return { ...msg, content: stripUserBoilerplate(content) };
    }

    if (Array.isArray(content)) {
      const newBlocks: ContentBlock[] = content.flatMap((block) => {
        if (block.type === 'text' && typeof block.text === 'string') {
          const cleaned = stripUserBoilerplate(block.text);
          return cleaned ? [{ ...block, text: cleaned }] : [];
        }
        return [block];
      });
      return { ...msg, content: newBlocks };
    }

    return msg;
  });
}
