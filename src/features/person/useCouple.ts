import { type IsoDate, type LoadedSession, weekday } from '@/engine';
import { useAppStore } from '@/store';

import { partnerStatus } from './status';
import { type PersonLabel, usePeople } from './usePerson';

/**
 * The session both have open (a couple workout left halfway), or `null`. It goes on in couple:
 * the solo route would leave the partner's workout open for good.
 */
export function useCoupleOpenSession(): IsoDate | null {
  return useAppStore((store) => {
    const mine = store.state.active;
    const theirs = store.partner?.state.active;
    if (!store.state.partner?.active || !mine || !theirs) return null;
    const strength = mine.kind === 'strength' && theirs.kind === 'strength';
    return strength && mine.sessionId && mine.sessionId === theirs.sessionId
      ? mine.sessionId
      : null;
  });
}

/**
 * The partner, when this session is to be done in couple today: a partner is active and able to
 * train (first launch finished, no safety stop), the session is today's and falls on a pair day,
 * and neither of them has started or finished it. A couple workout left halfway goes on in couple
 * whatever the day. Otherwise `null`: the usual solo card.
 */
export function useCouple(
  session: Pick<LoadedSession, 'id' | 'date'>,
  today: IsoDate,
  startedAlone: boolean,
): PersonLabel | null {
  const people = usePeople();
  const together = useCoupleOpenSession() === session.id;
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
  return eligible && (together || (session.date === today && !startedAlone)) ? people.p2 : null;
}

/** True when the partner has a strength workout open on this session (a couple workout left halfway). */
export function usePartnerOpen(sessionId: string): boolean {
  return useAppStore((store) => {
    const open = store.partner?.state.active;
    return open?.kind === 'strength' && open.sessionId === sessionId;
  });
}
