import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { addPartner, deactivatePartner } from '@/store';
import { TEST_TODAY } from '@/test/setup';

import { HeaderAvatars } from './HeaderAvatars';

describe('HeaderAvatars', () => {
  it('without a partner shows only your avatar, which opens your profile', () => {
    render(<HeaderAvatars />);
    const links = screen.getAllByRole('link');
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAttribute('href', '#/profilo');
    expect(links[0]).toHaveAccessibleName(/’s profile$/);
  });

  it('with an active partner adds theirs, which opens their profile', () => {
    addPartner('Giulia', TEST_TODAY);
    render(<HeaderAvatars />);
    expect(screen.getByRole('link', { name: 'Giulia’s profile' })).toHaveAttribute(
      'href',
      '#/partner',
    );
    expect(screen.getAllByRole('link')).toHaveLength(2);
  });

  it('a removed partner has no avatar', () => {
    addPartner('Giulia', TEST_TODAY);
    deactivatePartner();
    render(<HeaderAvatars />);
    expect(screen.getAllByRole('link')).toHaveLength(1);
  });
});
