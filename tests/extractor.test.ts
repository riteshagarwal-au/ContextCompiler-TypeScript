import { extract } from '../src/extractor';
import type { Message } from '../src/boilerplate-stripper';
import type { LLMUsage } from '../src/extractor';

const SYSTEM_WITH_SKILLS = `
<skill>
<name>gitpush</name>
<description>Push code to GitHub</description>
<file>SKILL.md</file>
</skill>
<skill>
<name>restart-server</name>
<description>Restart the server process</description>
<file>SKILL2.md</file>
</skill>
<instructions>General agent behaviour.</instructions>
`;

function makeMessages(systemContent: string, userQuery: string): Message[] {
  return [
    { role: 'system', content: systemContent },
    { role: 'user', content: userQuery },
  ];
}

describe('extract', () => {
  it('removes sections not in keep list', async () => {
    const messages = makeMessages(SYSTEM_WITH_SKILLS, 'push my code to github');

    const callLLM = jest.fn().mockResolvedValue({
      text: '["skill:gitpush"]',
      usage: { inputTokens: 100, outputTokens: 10 } as LLMUsage,
    });

    const result = await extract(messages, callLLM);

    const systemContent = result.messages[0].content as string;
    expect(systemContent).toContain('gitpush');
    expect(systemContent).not.toContain('restart-server');
    expect(result.removedSections).toContain('skill:restart-server');
    expect(result.removedSections).toContain('vscode:instructions');
  });

  it('returns original messages on LLM error', async () => {
    const messages = makeMessages(SYSTEM_WITH_SKILLS, 'hello');

    const callLLM = jest.fn().mockRejectedValue(new Error('network error'));

    const result = await extract(messages, callLLM);

    expect(result.messages).toEqual(messages);
    expect(result.removedSections).toEqual([]);
  });

  it('returns original messages when system prompt is empty', async () => {
    const messages: Message[] = [
      { role: 'user', content: 'just a question' },
    ];
    const callLLM = jest.fn();

    const result = await extract(messages, callLLM);

    expect(callLLM).not.toHaveBeenCalled();
    expect(result.messages).toEqual(messages);
  });

  it('handles ```json``` fenced response from LLM', async () => {
    const messages = makeMessages(SYSTEM_WITH_SKILLS, 'restart the server');

    const callLLM = jest.fn().mockResolvedValue({
      text: '```json\n["skill:restart-server"]\n```',
      usage: { inputTokens: 50, outputTokens: 5 } as LLMUsage,
    });

    const result = await extract(messages, callLLM);

    const systemContent = result.messages[0].content as string;
    expect(systemContent).toContain('restart-server');
    expect(systemContent).not.toContain('gitpush');
  });
});
