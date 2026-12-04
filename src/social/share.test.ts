import { afterEach, describe, expect, it, vi } from 'vitest';

import { findChatLink, shareText } from './share';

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

  it('falls back to manual when it fails', async () => {
    stub({ share: vi.fn().mockRejectedValue(new Error('boom')) });
    expect(await shareText('ciao', 'share', null)).toBe('manual');
  });

  it('says the phone cannot share from here when the share sheet is missing (http)', async () => {
    stub({});
    expect(await shareText('ciao', 'share', null)).toBe('noShare');
  });

  it('opens the saved chat link when the share sheet is missing', async () => {
    const open = stub({});
    expect(await shareText('ciao', 'share', LINK)).toBe('openedNoCopy');
    expect(open).toHaveBeenCalledWith(LINK, '_blank', 'noopener');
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

  it('says the link is missing when there is none to open, with or without the clipboard', async () => {
    const open = stub(clipboard(vi.fn().mockResolvedValue(undefined)));
    expect(await shareText('ciao', 'chat', null)).toBe('noLink');
    stub({});
    expect(await shareText('ciao', 'chat', null)).toBe('noLink');
    expect(open).not.toHaveBeenCalled();
  });

  it.each([
    null,
    'http://signal.me/#p/+39',
    'https://evil.example/signal.me',
    'javascript:alert(1)',
  ])('never opens a link that is not allowed (%s)', async (link) => {
    const open = stub(clipboard(vi.fn().mockResolvedValue(undefined)));
    expect(await shareText('ciao', 'chat', link)).toBe('noLink');
    expect(open).not.toHaveBeenCalled();
  });
});

describe('findChatLink', () => {
  it('takes the Signal link out of what was pasted', () => {
    expect(findChatLink(' https://signal.group/#CjQKIabc_-x ')).toBe(
      'https://signal.group/#CjQKIabc_-x',
    );
    expect(findChatLink('Unisciti al mio gruppo Signal: https://signal.group/#CjQK%3D\n')).toBe(
      'https://signal.group/#CjQK%3D',
    );
    expect(findChatLink('https://signal.me/#eu/abc')).toBe('https://signal.me/#eu/abc');
  });

  it('finds nothing in other links or plain text', () => {
    expect(findChatLink('https://evil.example/signal.group/#x')).toBeNull();
    expect(findChatLink('http://signal.group/#x')).toBeNull();
    expect(findChatLink('ciao')).toBeNull();
    expect(findChatLink('')).toBeNull();
  });
});
