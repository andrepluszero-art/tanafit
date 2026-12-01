import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { InfoPanel } from './InfoPanel';

describe('InfoPanel', () => {
  it('shows the credits and the medical notice', () => {
    render(<InfoPanel />);
    expect(screen.getByText(/Homebody, by Khoren Markosyan/)).toBeVisible();
    expect(screen.getByText(/free-exercise-db \(Unlicense\)/)).toBeVisible();
    expect(screen.getByText(/Herrmann SD, et al\. 2024 Adult Compendium/)).toBeVisible();
    expect(screen.getByRole('link', { name: 'Compendium website' })).toHaveAttribute(
      'href',
      'https://pacompendium.com',
    );
    expect(screen.getByText(/not medical advice/)).toBeVisible();
  });
});
