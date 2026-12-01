import type { IsoDate } from '@/engine';

import { type AppState, isAllowedChatLink } from '../schema';
import type { Patch, Snapshot } from '../types';

type Social = AppState['social'];

/** Name, mode and chat link. A link that is not a Signal link is ignored. */
export function setSocial(
  { state }: Snapshot,
  changes: Partial<Pick<Social, 'displayName' | 'shareMode' | 'chatLink'>>,
): Patch {
  if (changes.chatLink && !isAllowedChatLink(changes.chatLink)) return {};
  return { state: { ...state, social: { ...state.social, ...changes } } };
}

/** Remembers the variant just sent (the last five per kind) and, for a weekly summary, its week. */
export function markShared(
  { state }: Snapshot,
  kind: string,
  index: number,
  weeklyFor?: IsoDate,
): Patch {
  const { social } = state;
  return {
    state: {
      ...state,
      social: {
        ...social,
        recent: { ...social.recent, [kind]: [...(social.recent[kind] ?? []), index].slice(-5) },
        lastWeeklyFor: weeklyFor ?? social.lastWeeklyFor,
      },
    },
  };
}
