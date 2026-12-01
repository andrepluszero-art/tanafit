import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { actions } from '@/store';

import { AnnounceDialog } from './AnnounceDialog';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('AnnounceDialog', () => {
  it('shows the message for tomorrow and downloads a calendar file', async () => {
    const user = userEvent.setup();
    actions.setSocial({ displayName: 'Anna' });
    const share = vi.fn();
    vi.stubGlobal('navigator', { canShare: () => true, share });
    const blobs: Blob[] = [];
    vi.stubGlobal('URL', {
      createObjectURL: (blob: Blob) => (blobs.push(blob), 'blob:x'),
      revokeObjectURL: () => undefined,
    });
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);
    render(<AnnounceDialog onClose={() => undefined} />);

    await user.click(screen.getByRole('button', { name: 'Announce' }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText(/Anna/)).toHaveTextContent(/tomorrow/);
    expect(within(dialog).getByText(/Anna/)).toHaveTextContent(/18:30/);

    await user.click(within(dialog).getByRole('button', { name: 'Add to calendar' }));
    // Downloaded, never shared: the iOS share sheet has no Calendar for .ics files.
    expect(share).not.toHaveBeenCalled();
    expect(click).toHaveBeenCalledTimes(1);
    expect(await blobs[0]!.text()).toContain('TRIGGER:-PT30M');
  });
});
