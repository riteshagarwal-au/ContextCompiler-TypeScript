import { detectMode } from '../src/mode-detector';

describe('detectMode', () => {
  it('returns agent when header is immersive', () => {
    expect(detectMode({ 'x-github-copilot-chat-mode': 'immersive' }, {})).toBe('agent');
  });

  it('returns ask when header is conversation', () => {
    expect(detectMode({ 'x-github-copilot-chat-mode': 'conversation' }, {})).toBe('ask');
  });

  it('returns ask when header is absent', () => {
    expect(detectMode({}, {})).toBe('ask');
  });

  it('returns agent when tools array is non-empty', () => {
    expect(detectMode({}, { tools: [{ name: 'run_shell' }] })).toBe('agent');
  });

  it('returns ask when tools array is empty', () => {
    expect(detectMode({}, { tools: [] })).toBe('ask');
  });

  it('header takes priority over tools', () => {
    expect(
      detectMode(
        { 'x-github-copilot-chat-mode': 'immersive' },
        { tools: [] },
      ),
    ).toBe('agent');
  });
});
