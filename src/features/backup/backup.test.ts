import { afterEach, describe, expect, it, vi } from 'vitest';

import { useAppStore } from '@/store';

import { isBackupDue, shareBackup } from './backup';

const DAY = 86_400_000;
const now = Date.parse('2026-12-01T12:00:00Z');

afterEach(() => vi.unstubAllGlobals());

describe('isBackupDue', () => {
  it('is due when never saved or older than 7 days', () => {
    expect(isBackupDue(null, now)).toBe(true);
    expect(isBackupDue(now - 6 * DAY, now)).toBe(false);
    expect(isBackupDue(now - 8 * DAY, now)).toBe(true);
  });
});

describe('shareBackup', () => {
  it('records the time of a backup that was shared', async () => {
    vi.stubGlobal('navigator', {
      canShare: () => true,
      share: vi.fn().mockResolvedValue(undefined),
    });
    useAppStore.setState((s) => ({ state: { ...s.state, lastBackupAt: null } }));
    expect(await shareBackup('2026-12-01')).toBe('shared');
    expect(useAppStore.getState().state.lastBackupAt).toBeGreaterThan(0);
  });

  it('leaves the time alone when the user cancels', async () => {
    const abort = new DOMException('closed', 'AbortError');
    vi.stubGlobal('navigator', { canShare: () => true, share: vi.fn().mockRejectedValue(abort) });
    useAppStore.setState((s) => ({ state: { ...s.state, lastBackupAt: null } }));
    expect(await shareBackup('2026-12-01')).toBe('cancelled');
    expect(useAppStore.getState().state.lastBackupAt).toBeNull();
  });
});
