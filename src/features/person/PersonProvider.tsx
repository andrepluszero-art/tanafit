import type { ReactNode } from 'react';

import type { Person } from '@/store';

import { PersonContext } from './usePerson';

/**
 * Sets whose data the screens below work on: the owner (`me`, the default) or the partner (`p2`).
 * With no partner in the store `p2` falls back to the owner.
 */
export function PersonProvider({ person, children }: { person: Person; children: ReactNode }) {
  return <PersonContext.Provider value={person}>{children}</PersonContext.Provider>;
}
