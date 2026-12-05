import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { SetInput } from './SetInput';
import { pickOptions } from './shared';

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));

describe('pickOptions', () => {
  it('goes from 0 to the target in ones for reps, and above it up to the cap', () => {
    expect(pickOptions(4, 8, false, false)).toEqual([0, 1, 2, 3, 4]);
    expect(pickOptions(4, 8, false, true)).toEqual([5, 6, 7, 8]);
  });

  it('goes in steps of 5 s for long holds, in ones for short ones', () => {
    expect(pickOptions(45, 60, true, false)).toEqual([0, 5, 10, 15, 20, 25, 30, 35, 40, 45]);
    expect(pickOptions(45, 60, true, true)).toEqual([50, 55, 60]);
    expect(pickOptions(32, 60, true, false).at(-1)).toBe(32);
    expect(pickOptions(10, 20, true, false)).toHaveLength(11);
  });
});

describe('SetInput', () => {
  it('logs the target with the big button, with no plus and minus', () => {
    const onConfirm = vi.fn();
    render(<SetInput target={8} max={16} timed={false} countdown={false} onConfirm={onConfirm} />);
    expect(screen.queryByRole('button', { name: /One (more|less)/ })).not.toBeInTheDocument();
    click('All done (8)');
    expect(onConfirm).toHaveBeenCalledWith(8);
  });

  it('logs the tapped number of the grid once,', () => {
    const onConfirm = vi.fn();
    render(<SetInput target={8} max={16} timed={false} countdown={false} onConfirm={onConfirm} />);
    click('I did fewer');
    const grid = screen.getByRole('group', { name: 'How many did you do?' });
    expect(within(grid).getAllByRole('button')).toHaveLength(9);
    click('3');
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onConfirm).toHaveBeenCalledWith(3);
    // the grid is closed
    expect(screen.queryByRole('group')).not.toBeInTheDocument();
  });

  it('asks for seconds in steps for a timed set, without the countdown for a correction', () => {
    const onConfirm = vi.fn();
    render(<SetInput target={30} max={60} timed countdown={false} onConfirm={onConfirm} />);
    click('Held it all (30 s)');
    expect(onConfirm).toHaveBeenLastCalledWith(30);
    click('I held less');
    const grid = screen.getByRole('group', { name: 'How many seconds did you hold?' });
    expect(
      within(grid)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['0 s', '5 s', '10 s', '15 s', '20 s', '25 s', '30 s']);
    click('20 s');
    expect(onConfirm).toHaveBeenLastCalledWith(20);
  });
});
