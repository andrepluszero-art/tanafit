import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { PersonBand } from './PersonBadge';

const person = { id: 'p2', name: 'Giuliana Maria', initial: 'G', color: 'partner' } as const;

describe('PersonBand', () => {
  it('puts the prefix over the name in one block, so that they never pull apart', () => {
    render(<PersonBand person={person} prefix="Turno di" />);
    const prefix = screen.getByText('Turno di');
    const name = screen.getByText('Giuliana Maria');
    expect(prefix.parentElement).toBe(name.parentElement);
    expect(prefix.parentElement?.className).toMatch(/bandText/);
  });

  it('shows just the name without a prefix', () => {
    render(<PersonBand person={person} />);
    expect(screen.getByText('Giuliana Maria').parentElement?.className).toMatch(/bandText/);
    expect(screen.queryByText('Turno di')).toBeNull();
  });
});
