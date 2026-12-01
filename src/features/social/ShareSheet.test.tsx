import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { actions, useAppStore } from '@/store';

import { ShareSheet } from './ShareSheet';

afterEach(() => vi.unstubAllGlobals());

const props = { context: { minutes: 40, kcal: null }, onClose: () => undefined };

describe('ShareSheet', () => {
  it('asks for the name first, then shows the message', async () => {
    const user = userEvent.setup();
    render(<ShareSheet {...props} kind="finish" />);
    await user.type(screen.getByLabelText('Your name in the messages'), 'Anna');
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    expect(screen.getByText(/Anna/)).toBeInTheDocument();
    expect(screen.getByText(/40/)).toBeInTheDocument();
    expect(screen.queryByText(/kcal/)).not.toBeInTheDocument();
  });

  it('keeps the text and shows a hint when sharing is not possible', async () => {
    const user = userEvent.setup();
    actions.setSocial({ displayName: 'Anna' });
    vi.stubGlobal('navigator', { share: vi.fn().mockRejectedValue(new Error('no')) });
    const onClose = vi.fn();
    render(<ShareSheet {...props} kind="finish" onClose={onClose} />);
    await user.click(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Select the text above');
    expect(screen.getByText(/Anna/)).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    expect(useAppStore.getState().state.social.recent.finish).toBeUndefined();
  });

  it('stays quiet when the user closes the share sheet', async () => {
    const user = userEvent.setup();
    actions.setSocial({ displayName: 'Anna' });
    const share = vi.fn().mockRejectedValue(new DOMException('x', 'AbortError'));
    vi.stubGlobal('navigator', { share });
    const onClose = vi.fn();
    render(<ShareSheet {...props} kind="finish" onClose={onClose} />);
    await user.click(screen.getByRole('button', { name: 'Send' }));
    expect(share).toHaveBeenCalled();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('remembers the variant and closes after a successful share', async () => {
    const user = userEvent.setup();
    actions.setSocial({ displayName: 'Anna' });
    vi.stubGlobal('navigator', { share: vi.fn().mockResolvedValue(undefined) });
    const onClose = vi.fn();
    render(<ShareSheet {...props} kind="weeklyMid" weeklyFor="2026-10-12" onClose={onClose} />);
    await user.click(screen.getByRole('button', { name: 'Send' }));
    expect(onClose).toHaveBeenCalled();
    const { social } = useAppStore.getState().state;
    expect(social.recent.weeklyMid).toHaveLength(1);
    expect(social.lastWeeklyFor).toBe('2026-10-12');
  });
});
