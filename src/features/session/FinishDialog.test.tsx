import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { FinishDialog } from './FinishDialog';

const open = (startedAt: number) =>
  render(<FinishDialog startedAt={startedAt} onSave={() => undefined} onClose={() => undefined} />);

describe('FinishDialog', () => {
  it('proposes the elapsed minutes', () => {
    open(Date.now() - 45 * 60_000);
    expect(screen.getByLabelText('Duration (minutes)')).toHaveValue('45');
  });

  it('caps the proposal for a workout left open for days', () => {
    open(Date.now() - 3 * 24 * 60 * 60_000);
    expect(screen.getByLabelText('Duration (minutes)')).toHaveValue('600');
  });
});
