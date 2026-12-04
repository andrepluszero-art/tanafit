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

  describe('with a saved Signal chat link', () => {
    const LINK = 'https://signal.group/#abc';
    const chat = () =>
      actions.setSocial({ displayName: 'Anna', shareMode: 'chat', chatLink: LINK });

    it('copies the text, opens Signal and closes', async () => {
      const user = userEvent.setup();
      chat();
      const open = vi.fn();
      vi.stubGlobal('open', open);
      vi.stubGlobal('navigator', {
        clipboard: { writeText: vi.fn().mockResolvedValue(undefined) },
      });
      const onClose = vi.fn();
      render(<ShareSheet {...props} kind="finish" onClose={onClose} />);
      await user.click(screen.getByRole('button', { name: 'Send' }));
      expect(open).toHaveBeenCalledWith(LINK, '_blank', 'noopener');
      expect(onClose).toHaveBeenCalled();
    });

    it('opens Signal even without a clipboard (http), and shows the text to copy', async () => {
      const user = userEvent.setup();
      chat();
      const open = vi.fn();
      vi.stubGlobal('open', open);
      vi.stubGlobal('navigator', {});
      const onClose = vi.fn();
      render(<ShareSheet {...props} kind="finish" onClose={onClose} />);
      await user.click(screen.getByRole('button', { name: 'Send' }));
      expect(open).toHaveBeenCalledWith(LINK, '_blank', 'noopener');
      expect(await screen.findByRole('status')).toHaveTextContent('Signal is open, but');
      expect(screen.getByText(/Anna/)).toBeInTheDocument();
      expect(onClose).not.toHaveBeenCalled();
      expect(useAppStore.getState().state.social.recent.finish).toHaveLength(1);
    });

    it('opens Signal when the clipboard is denied', async () => {
      const user = userEvent.setup();
      chat();
      const open = vi.fn();
      vi.stubGlobal('open', open);
      vi.stubGlobal('navigator', {
        clipboard: { writeText: vi.fn().mockRejectedValue(new Error('denied')) },
      });
      render(<ShareSheet {...props} kind="finish" />);
      await user.click(screen.getByRole('button', { name: 'Send' }));
      expect(open).toHaveBeenCalled();
      expect(await screen.findByRole('status')).toHaveTextContent('Signal is open, but');
    });

    it('opens nothing and asks to copy by hand when the link is not allowed', async () => {
      const user = userEvent.setup();
      // The store refuses such a link, so a stale or hand-edited value is put in directly.
      useAppStore.setState((store) => ({
        state: {
          ...store.state,
          social: {
            ...store.state.social,
            displayName: 'Anna',
            shareMode: 'chat',
            chatLink: 'https://evil.example/x',
          },
        },
      }));
      const open = vi.fn();
      vi.stubGlobal('open', open);
      vi.stubGlobal('navigator', {});
      render(<ShareSheet {...props} kind="finish" />);
      await user.click(screen.getByRole('button', { name: 'Send' }));
      expect(open).not.toHaveBeenCalled();
      expect(await screen.findByRole('status')).toHaveTextContent('Signal chat link is missing');
    });
  });

  describe('on a phone that cannot share from here (http)', () => {
    it('says so, instead of a generic failure, when no chat link is saved', async () => {
      const user = userEvent.setup();
      actions.setSocial({ displayName: 'Anna' });
      vi.stubGlobal('navigator', {});
      render(<ShareSheet {...props} kind="finish" />);
      await user.click(screen.getByRole('button', { name: 'Send' }));
      expect(await screen.findByRole('status')).toHaveTextContent('cannot share from here');
    });

    it('opens the saved Signal link even in share mode', async () => {
      const user = userEvent.setup();
      const LINK = 'https://signal.group/#abc';
      actions.setSocial({ displayName: 'Anna', chatLink: LINK });
      const open = vi.fn();
      vi.stubGlobal('open', open);
      vi.stubGlobal('navigator', {});
      render(<ShareSheet {...props} kind="finish" />);
      await user.click(screen.getByRole('button', { name: 'Send' }));
      expect(open).toHaveBeenCalledWith(LINK, '_blank', 'noopener');
      expect(await screen.findByRole('status')).toHaveTextContent('Signal is open, but');
    });
  });
});
