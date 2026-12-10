import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  buildPlan,
  computeLoads,
  type LoadedItem,
  type LoadedSession,
  type Prescription,
} from '@/engine';
import { catalog, makeInput } from '@/engine/__tests__/helpers';

import { StartInfo } from './StartInfo';

// What the warm-up and the cool-down are made of is the engine's business: here it is fixed.
const warm = vi.hoisted(() => ({
  steps: [] as { stretchId: string; seconds: number }[],
  seconds: { warmUp: 360, coolDown: 300 },
}));
vi.mock('@/engine', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  buildWarmUp: () => ({ moves: warm.steps, lightSet: null }),
  buildCoolDown: () => [],
  warmUpSeconds: () => warm.seconds.warmUp,
  coolDownSeconds: () => warm.seconds.coolDown,
}));

beforeEach(() => {
  warm.steps = [];
  warm.seconds = { warmUp: 360, coolDown: 300 };
});

const input = makeInput();
const base: LoadedSession = computeLoads(buildPlan(input, catalog), input, catalog).sessions[0]!;

const weighted = (kg: number): Prescription => ({
  type: 'weighted',
  capacity: 1,
  edited: false,
  weight: kg,
  reps: 10,
  options: [kg],
});
const reps: Prescription = { type: 'reps', capacity: 1, edited: false, reps: 10 };
const timed: Prescription = { type: 'timed', capacity: 1, edited: false, seconds: 30 };

const item = (exerciseId: string, prescription: Prescription): LoadedItem => ({
  ...base.items[0]!,
  exerciseId,
  prescription,
});
const sessionOf = (...items: LoadedItem[]): LoadedSession => ({ ...base, minutes: 45, items });

describe('StartInfo', () => {
  it('without equipment there is no "You will need" line, only the time', () => {
    const session = sessionOf(item('Pushups', reps), item('Plank', timed));
    render(<StartInfo session={session} equipment={{}} />);
    expect(screen.queryByText(/You will need/)).not.toBeInTheDocument();
    // 360 + 300 s = 11 minutes
    expect(screen.getByText('45 min + 11 min of warm-up and cool-down')).toBeInTheDocument();
  });

  it('rounds the warm-up and cool-down up to the minute', () => {
    warm.seconds = { warmUp: 361, coolDown: 300 };
    render(
      <StartInfo session={{ ...sessionOf(item('Pushups', reps)), minutes: 30 }} equipment={{}} />,
    );
    expect(screen.getByText('30 min + 12 min of warm-up and cool-down')).toBeInTheDocument();
  });

  it('lists the dumbbells with the loads of the session, the pull-up bar and the towel', () => {
    const session = sessionOf(
      item('Dumbbell_Bench_Press', weighted(10)),
      item('Dumbbell_Bench_Press', weighted(3)),
      item('Pullups', reps),
      item('Towel_Row', timed),
    );
    render(
      <StartInfo
        session={session}

        equipment={{ db: true, bench: true, bar: true, towel: true }}
      />,
    );
    expect(
      screen.getByText('You will need: 3 and 10 kg dumbbells, bench, pull-up bar, and towel.'),
    ).toBeInTheDocument();
  });

  it('adds what the warm-up and cool-down need, once each', () => {
    warm.steps = [
      { stretchId: 'Calf_Stretch_Hands_Against_Wall', seconds: 30 },
      { stretchId: 'One_Arm_Against_Wall', seconds: 30 },
      { stretchId: 'Ankle_Circles', seconds: 35 },
    ];
    render(<StartInfo session={sessionOf(item('Pushups', reps))} equipment={{}} />);
    // Ankle circles accept a wall or a chair: the wall is already needed.
    expect(screen.getByText('You will need: a wall.')).toBeInTheDocument();
  });

  it('a move that accepts a wall or a chair asks for either when nothing else decides it', () => {
    warm.steps = [{ stretchId: 'Ankle_Circles', seconds: 35 }];
    render(<StartInfo session={sessionOf(item('Pushups', reps))} equipment={{}} />);
    expect(screen.getByText('You will need: a wall or a chair.')).toBeInTheDocument();
  });

  it('the time shown is the estimate of the session, not the minutes of the schedule', () => {
    const long = { ...sessionOf(item('Pushups', reps)), minutes: 62 };
    render(<StartInfo session={long} equipment={{}} />);
    expect(screen.getByText('62 min + 11 min of warm-up and cool-down')).toBeInTheDocument();
  });

  it('a pair: the time is that of the longer session', () => {
    const mine = { ...sessionOf(item('Pushups', reps)), minutes: 40 };
    const theirs = { ...sessionOf(item('Pushups', reps)), minutes: 55 };
    render(<StartInfo session={mine} partnerSession={theirs} equipment={{}} />);
    expect(screen.getByText('55 min + 11 min of warm-up and cool-down')).toBeInTheDocument();
  });

  it('a pair: the gear of the two sessions in one line, loads together', () => {
    const mine = sessionOf(item('Dumbbell_Bench_Press', weighted(10)));
    const theirs = sessionOf(item('Dumbbell_Bench_Press', weighted(4)), item('Pullups', reps));
    render(
      <StartInfo
        session={mine}
        partnerSession={theirs}

        equipment={{ db: true, bench: true, bar: true }}
      />,
    );
    expect(
      screen.getByText('You will need: 4 and 10 kg dumbbells, bench, and pull-up bar.'),
    ).toBeInTheDocument();
    expect(screen.getAllByText(/You will need/)).toHaveLength(1);
  });
});
