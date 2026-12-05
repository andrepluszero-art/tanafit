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
  const eligible = usePairDay(session.id, false);
  return eligible && (together || (session.date === today && !startedAlone)) ? people.p2 : null;
}

/** The partner is able to train and the session falls on a pair day; `skipped`: they skipped it or not. */
function usePairDay(sessionId: IsoDate, skipped: boolean): boolean {
  return useAppStore((store) => {
    const registry = store.state.partner;
    if (!registry?.active || !store.partner) return false;
    const theirs = store.partner.state;
    return (
      partnerStatus(theirs) === 'ready' &&
      registry.pairDays.includes(weekday(sessionId)) &&
      !theirs.done[sessionId] &&
      !!theirs.skipped[sessionId] === skipped
    );
  });
}

/**
 * True when today's session would be in couple but the owner chose "Oggi senza partner" (the partner
 * has it skipped): the way back to couple is still offered until the owner starts alone.
 */
export function useCoupleSkipped(
  session: Pick<LoadedSession, 'id' | 'date'>,
  today: IsoDate,
  startedAlone: boolean,
): boolean {
  const skipped = usePairDay(session.id, true);
  return skipped && session.date === today && !startedAlone;
}

/**
 * True when the partner, active in the couple, has a strength workout open on this session (a couple
 * workout left halfway). A deactivated partner is not asked about.
 */
export function usePartnerOpen(sessionId: string): boolean {
  return useAppStore((store) => {
    if (!store.state.partner?.active) return false;
    const open = store.partner?.state.active;
    return open?.kind === 'strength' && open.sessionId === sessionId;
  });
}
