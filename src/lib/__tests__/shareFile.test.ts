import { afterEach, describe, expect, it, vi } from 'vitest';

import { shareFile } from '../shareFile';

const file = new File(['x'], 'tanafit.ics', { type: 'text/calendar' });

afterEach(() => vi.unstubAllGlobals());

function stubDownload() {
  const createObjectURL = vi.fn(() => 'blob:x');
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() }));
  return createObjectURL;
}

describe('shareFile', () => {
  it('shares through the system sheet when files are supported', async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { canShare: () => true, share });
    expect(await shareFile(file)).toBe('shared');
    expect(share).toHaveBeenCalledWith({ files: [file] });
  });

  it('downloads when canShare is missing or refuses files', async () => {
    const download = stubDownload();
    vi.stubGlobal('navigator', {});
    expect(await shareFile(file)).toBe('downloaded');
    vi.stubGlobal('navigator', { canShare: () => false, share: vi.fn() });
    expect(await shareFile(file)).toBe('downloaded');
    expect(download).toHaveBeenCalledTimes(2);
  });

  it('reports a cancelled sheet without downloading', async () => {
    const download = stubDownload();
    const share = vi.fn().mockRejectedValue(new DOMException('x', 'AbortError'));
    vi.stubGlobal('navigator', { canShare: () => true, share });
    expect(await shareFile(file)).toBe('cancelled');
    expect(download).not.toHaveBeenCalled();
  });

  it('downloads when sharing fails for another reason', async () => {
    const download = stubDownload();
    const share = vi.fn().mockRejectedValue(new Error('boom'));
    vi.stubGlobal('navigator', { canShare: () => true, share });
    expect(await shareFile(file)).toBe('downloaded');
    expect(download).toHaveBeenCalled();
  });
});
