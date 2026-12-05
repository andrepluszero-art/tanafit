import { createContext, useContext } from 'react';
import { useTranslation } from 'react-i18next';

import type { Snapshot } from '@/store';
import { type Actions, actionsFor, type AppState, type Person, useAppStore } from '@/store';

/** Which of the two fixed colours a person has: the owner of the phone is blue, the partner orange. */
export type PersonColor = 'me' | 'partner';

/** How a person is shown: always a colour, a name and an initial together, never the colour alone. */
export type PersonLabel = { id: Person; name: string; initial: string; color: PersonColor };

export const PersonContext = createContext<Person>('me');

export function initialOf(name: string): string {
  return Array.from(name.trim())[0]?.toUpperCase() ?? '?';
}

/** The labels of the owner and, when there is a partner (active or not), of the partner. */
export function usePeople(): { me: PersonLabel; p2: PersonLabel | null } {
  const { t } = useTranslation();
  const ownName = useAppStore((store) => store.state.social.displayName.trim());
  const partnerName = useAppStore((store) => store.state.partner?.name ?? null);
  const me = ownName || t('person.me');
  return {
    me: { id: 'me', name: me, initial: initialOf(me), color: 'me' },
    p2: partnerName
      ? { id: 'p2', name: partnerName, initial: initialOf(partnerName), color: 'partner' }
      : null,
  };
}

export type PersonView = PersonLabel &
  Snapshot & {
    /** The stored data of this person. */
    state: AppState;
    /** Their actions on their own data. */
    actions: Actions;
    isPartner: boolean;
  };

/** The person the screens work on (see {@link PersonProvider}): their data, actions, name, colour and initial. */
export function usePerson(): PersonView {
  const requested = useContext(PersonContext);
  const id: Person = useAppStore((store) => (requested === 'p2' && store.partner ? 'p2' : 'me'));
  const state = useAppStore((store) => (id === 'p2' ? store.partner?.state : store.state));
  const history = useAppStore((store) => (id === 'p2' ? store.partner?.history : store.history));
  const setLogs = useAppStore((store) => (id === 'p2' ? store.partner?.setLogs : store.setLogs));
  const workouts = useAppStore((store) => (id === 'p2' ? store.partner?.workouts : store.workouts));
  const people = usePeople();
  const label = (id === 'p2' ? people.p2 : null) ?? people.me;
  // `id` is `p2` only when the partner is loaded, so the data below is there.
  return {
    ...label,
    state: state!,
    history: history ?? [],
    setLogs: setLogs ?? {},
    workouts: workouts ?? [],
    actions: actionsFor(id),
    isPartner: id === 'p2',
  };
}

/** The stored state of a person right now (for code that reads the store outside of a render). */
export function getPersonState(person: Person): AppState {
  const store = useAppStore.getState();
  return person === 'p2' && store.partner ? store.partner.state : store.state;
}

/** Whose data the screens show now: the partner only while one is active and chosen (see `PersonSelect`). */
export function useViewed(): Person {
  return useAppStore((store) =>
    store.viewed === 'p2' && store.partner && store.state.partner?.active ? 'p2' : 'me',
  );
}
