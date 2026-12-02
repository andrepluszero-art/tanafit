import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { SessionNotices } from './SessionNotices';

describe('SessionNotices', () => {
  it('says what was replaced or removed and why', () => {
    render(
      <SessionNotices
        session={{
          notices: [
            {
              kind: 'replaced',
              exerciseId: 'Side_Lateral_Raise',
              replacedBy: 'Pushups',
              weight: 4,
            },
            { kind: 'dropped', exerciseId: 'Goblet_Squat', weight: 24 },
          ],
        }}
      />,
    );
    const [replaced, dropped] = screen.getAllByRole('status');
    expect(replaced).toHaveTextContent(/Dumbbell Lateral Raise replaced by .*4 kg.*too heavy/);
    expect(dropped).toHaveTextContent(/removed.*24 kg.*too heavy/);
  });

  it('shows nothing without notices', () => {
    const { container } = render(<SessionNotices session={{}} />);
    expect(container).toBeEmptyDOMElement();
  });
});
