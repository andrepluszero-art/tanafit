import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { navigate, type Route } from '@/lib/router';
import { initStore, useAppStore } from '@/store';
import { createMemoryPersistence } from '@/store/persistence';

import { App } from './App';
import { usePwaStore } from './app/pwa';
import { TEST_TODAY } from './test/setup';

beforeEach(() => {
  navigate({ name: 'plan' }, { replace: true });
});

/** Navigates like a link click would; `replace` notifies listeners synchronously. */
function go(route: Route): void {
  act(() => navigate(route, { replace: true }));
}

describe('App shell', () => {
  it('opens on the plan with the four sections in the navigation', () => {
    render(<App />);
    const nav = screen.getByRole('navigation', { name: 'Sections' });
    expect(
      within(nav)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual(['Plan', 'Progress', 'Exercises', 'Body']);
    expect(within(nav).getByRole('link', { name: 'Plan' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Open settings' })).toHaveAttribute(
      'href',
      '#/settings',
    );
    expect(screen.getByRole('link', { name: 'Skip to content' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Full body A' })).toBeInTheDocument();
  });

  it('switches screens when the route changes', async () => {
    render(<App />);
    go({ name: 'settings' });
    expect(await screen.findByRole('heading', { level: 1, name: 'Settings' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Close settings' })).toHaveAttribute('href', '#/plan');
    const nav = screen.getByRole('navigation', { name: 'Sections' });
    expect(within(nav).queryByRole('link', { current: 'page' })).not.toBeInTheDocument();

    go({ name: 'exercises' });
    expect(within(nav).getByRole('link', { name: 'Exercises' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  it('closes settings back to the screen that opened them', async () => {
    render(<App />);
    go({ name: 'progress' });
    go({ name: 'settings' });
    expect(await screen.findByRole('link', { name: 'Close settings' })).toHaveAttribute(
      'href',
      '#/progress',
    );
    go({ name: 'schede' });
    expect(await screen.findByRole('link', { name: 'Close settings' })).toHaveAttribute(
      'href',
      '#/progress',
    );
  });

  it('hides the tab bar during a workout', async () => {
    render(<App />);
    go({ name: 'session', sessionId: '2026-10-19' });
    expect(await screen.findByText(/^Set 1 of \d+$/)).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Sections' })).not.toBeInTheDocument();
  });

  it('switches the theme and remembers the choice', async () => {
    render(<App />);
    go({ name: 'settings' });

    await userEvent.click(await screen.findByRole('radio', { name: 'Dark' }));
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(localStorage.getItem('tanafit.theme')).toBe('dark');

    await userEvent.click(screen.getByRole('radio', { name: 'System' }));
    expect(document.documentElement.dataset.theme).toBeUndefined();
  });

  it('warns when data cannot be saved', async () => {
    const broken = createMemoryPersistence();
    vi.spyOn(broken, 'load').mockRejectedValue(new Error('blocked'));
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await initStore({ persistence: broken, today: TEST_TODAY });

    render(<App />);
    expect(screen.getByRole('alert')).toHaveTextContent(/Storage is unavailable/);
  });
});

describe('App with unreadable data', () => {
  beforeEach(async () => {
    const persistence = createMemoryPersistence({ state: { version: 99 } as never });
    await initStore({ persistence, today: TEST_TODAY });
  });

  it('explains the problem and offers to start over, with a confirmation', async () => {
    render(<App />);
    expect(
      screen.getByRole('heading', { name: 'Your saved data could not be read' }),
    ).toBeVisible();
    expect(screen.getByText(/newer version of the app/)).toBeInTheDocument();
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Erase data and start over' }));
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await userEvent.click(screen.getByRole('button', { name: 'Erase data and start over' }));
    await userEvent.click(screen.getByRole('button', { name: 'Yes, erase everything' }));

    // Starting over is a real first launch: the welcome comes before the plan.
    expect(await screen.findByRole('heading', { name: 'Welcome to TanaFit' })).toBeInTheDocument();
  });
});

describe('App updates', () => {
  it('offers to reload when a new version is waiting', async () => {
    const applyUpdate = vi.fn();
    usePwaStore.setState({ updateReady: true, applyUpdate });
    render(<App />);
    const banner = screen.getByText('A new version of TanaFit is ready.');
    expect(banner).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Reload' }));
    expect(applyUpdate).toHaveBeenCalled();
    usePwaStore.setState({ updateReady: false });
  });
});

describe('App v1 reset notice', () => {
  it('shows once after the reset and can be closed', async () => {
    useAppStore.setState({ v1Reset: true });
    render(<App />);
    expect(screen.getByText(/reset the data of the previous version/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByText(/reset the data of the previous version/)).not.toBeInTheDocument();
    expect(useAppStore.getState().v1Reset).toBe(false);
  });
});
