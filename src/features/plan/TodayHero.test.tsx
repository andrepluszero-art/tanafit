import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { PlanScreen } from './PlanScreen';

// An exercise of the sample session has no photo.
vi.mock('@/data', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  hasPhoto: (id: string) => id !== 'Dumbbell_Bench_Press',
}));

describe('TodayHero photos', () => {
  it('exercises without a photo take no tile: the rest are counted and shown from the ones with a photo', () => {
    render(<PlanScreen />);
    const hero = screen.getByRole('region', { name: 'Full body A' });
    // 6 exercises, 5 with a photo: they all fit the 5 default tiles, so no "+N" tile.
    expect(within(hero).getAllByRole('img')).toHaveLength(5);
    expect(hero).not.toHaveTextContent('+');
  });
});
