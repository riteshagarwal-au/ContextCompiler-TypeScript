import { stripMessages, stripUserBoilerplate } from '../src/boilerplate-stripper';

const BOILERPLATE = `
<environment_info>macOS</environment_info>
<reminderInstructions>use 3 lines context</reminderInstructions>
<context>last command: ls</context>
<editorContext>file.ts</editorContext>
<workspace_info>some tree</workspace_info>
`;

describe('stripUserBoilerplate', () => {
  it('removes all five boilerplate tags', () => {
    const result = stripUserBoilerplate(BOILERPLATE);
    expect(result).not.toContain('<environment_info>');
    expect(result).not.toContain('<reminderInstructions>');
    expect(result).not.toContain('<context>');
    expect(result).not.toContain('<editorContext>');
    expect(result).not.toContain('<workspace_info>');
  });

  it('preserves <attachments>', () => {
    const text = '<attachments>image.png</attachments> hello';
    expect(stripUserBoilerplate(text)).toContain('<attachments>image.png</attachments>');
  });

  it('preserves <conversation-summary>', () => {
    const text = '<conversation-summary>summary here</conversation-summary>';
    expect(stripUserBoilerplate(text)).toContain('<conversation-summary>');
  });

  it('collapses excessive blank lines', () => {
    const text = 'hello\n\n\n\n\nworld';
    expect(stripUserBoilerplate(text)).toBe('hello\n\nworld');
  });
});

describe('stripMessages', () => {
  it('only strips user messages', () => {
    const messages = [
      { role: 'system', content: '<environment_info>x</environment_info>' },
      { role: 'user', content: '<environment_info>x</environment_info> actual question' },
      { role: 'assistant', content: '<environment_info>x</environment_info>' },
    ];
    const result = stripMessages(messages);
    // system and assistant unchanged
    expect(result[0].content).toContain('<environment_info>');
    expect(result[2].content).toContain('<environment_info>');
    // user stripped
    expect(result[1].content).not.toContain('<environment_info>');
    expect(result[1].content).toContain('actual question');
  });

  it('handles multipart content blocks', () => {
    const messages = [
      {
        role: 'user',
        content: [
          { type: 'text', text: '<environment_info>x</environment_info> question' },
          { type: 'image_url', url: 'http://example.com/img.png' },
        ],
      },
    ];
    const result = stripMessages(messages);
    const blocks = result[0].content as Array<{ type: string; text?: string }>;
    const textBlock = blocks.find((b) => b.type === 'text');
    expect(textBlock?.text).not.toContain('<environment_info>');
    expect(textBlock?.text).toContain('question');
  });
});
