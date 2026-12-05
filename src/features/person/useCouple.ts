import { type IsoDate, type LoadedSession, weekday } from '@/engine';
import { useAppStore } from '@/store';

import { partnerStatus } from './status';
import { type PersonLabel, usePeople } from './usePerson';

/**
 * The partner, when this session is to be done in couple today: a partner is active and able to
 * train (first launch finished, no safety stop), the session is today's and falls on a pair day,
 * and neither of them has started or finished it. Otherwise `null`: the usual solo card.
 */
export function useCouple(
  session: Pick<LoadedSession, 'id' | 'date'>,
  today: IsoDate,
  startedAlone: boolean,
): PersonLabel | null {
  const people = usePeople();
  const eligible = useAppStore((store) => {
    const registry = store.state.partner;
    if (!registry?.active || !store.partner) return false;
    const theirs = store.partner.state;
    return (
      partnerStatus(theirs) === 'ready' &&
      registry.pairDays.includes(weekday(session.id)) &&
      !theirs.done[session.id] &&
      !theirs.skipped[session.id]
    );
  });
  return eligible && session.date === today && !startedAlone ? people.p2 : null;
}
