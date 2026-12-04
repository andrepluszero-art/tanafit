import { afterEach, describe, expect, it, vi } from 'vitest';

import { shareText } from './share';

const LINK = 'https://signal.group/#abc';

afterEach(() => vi.unstubAllGlobals());

function stub(nav: Partial<Navigator>) {
  const open = vi.fn();
  vi.stubGlobal('navigator', nav);
  vi.stubGlobal('open', open);
  return open;
}

const clipboard = (writeText: () => Promise<void>) =>
  ({ clipboard: { writeText } }) as unknown as Partial<Navigator>;

describe('shareText, share mode', () => {
  it('uses the system share sheet', async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    stub({ share });
    expect(await shareText('ciao', 'share', null)).toBe('shared');
    expect(share).toHaveBeenCalledWith({ text: 'ciao' });
  });

  it('reports a cancel apart from a failure', async () => {
    stub({ share: vi.fn().mockRejectedValue(new DOMException('x', 'AbortError')) });
    expect(await shareText('ciao', 'share', null)).toBe('cancelled');
  });

  it('falls back to manual when it fails or it is missing', async () => {
    stub({ share: vi.fn().mockRejectedValue(new Error('boom')) });
    expect(await shareText('ciao', 'share', null)).toBe('manual');
    stub({});
    expect(await shareText('ciao', 'share', null)).toBe('manual');
  });
});

describe('shareText, chat mode', () => {
  it('copies the text and opens the chat link', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    const open = stub(clipboard(writeText));
    expect(await shareText('ciao', 'chat', LINK)).toBe('opened');
    expect(writeText).toHaveBeenCalledWith('ciao');
    expect(open).toHaveBeenCalledWith(LINK, '_blank', 'noopener');
  });

  it('still opens the chat, and says the text was not copied, when the clipboard fails', async () => {
    const open = stub(clipboard(vi.fn().mockRejectedValue(new Error('denied'))));
    expect(await shareText('ciao', 'chat', LINK)).toBe('openedNoCopy');
    expect(open).toHaveBeenCalledWith(LINK, '_blank', 'noopener');
  });

  it('still opens the chat when the clipboard is missing, as on http', async () => {
    const open = stub({});
    expect(await shareText('ciao', 'chat', LINK)).toBe('openedNoCopy');
    expect(open).toHaveBeenCalledWith(LINK, '_blank', 'noopener');
  });

  it('goes manual when there is no link to open, with or without the clipboard', async () => {
    const open = stub(clipboard(vi.fn().mockResolvedValue(undefined)));
    expect(await shareText('ciao', 'chat', null)).toBe('manual');
    stub({});
    expect(await shareText('ciao', 'chat', null)).toBe('manual');
    expect(open).not.toHaveBeenCalled();
  });

  it.each([
    null,
    'http://signal.me/#p/+39',
    'https://evil.example/signal.me',
    'javascript:alert(1)',
  ])('never opens a link that is not allowed (%s)', async (link) => {
    const open = stub(clipboard(vi.fn().mockResolvedValue(undefined)));
    expect(await shareText('ciao', 'chat', link)).toBe('manual');
    expect(open).not.toHaveBeenCalled();
  });
});
