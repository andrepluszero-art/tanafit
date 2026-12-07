import { useSyncExternalStore } from 'react';

import { MUSCLE_IDS, type MuscleId } from '@/data';
import { isIsoDate } from '@/engine';

/**
 * A minimal hash router. Hash routes work on any static host without
 * rewrite rules, and the app has only a handful of screens.
 *
 *   #/plan                      plan overview (default)
 *   #/session/2026-10-12        one workout
 *   #/allenamento/2026-10-12    the guided workout of one session
 *   #/coppia/2026-10-12         the same session done together with the partner (couple mode)
 *   #/cardio                    start or log a cardio session
 *   #/stretching                guided stretching only, for rest days
 *   #/progress
 *   #/exercises?mode=plan&muscle=chest
 *   #/body
 *   #/settings                  the app's settings (voice, theme, data), opened from the header, not a tab
 *   #/profilo                   your profile: personal data, load scale, Signal link, couple card
 *   #/partner                   the partner's profile (only with a partner)
 *   #/modifica                  edit the plan: calendar, equipment, excluded exercises
 *   #/schede                    editor of the personal plan
 *   #/benvenuto?step=safety    first launch: age, safety questions, test (step: safety or test to redo)
 *   #/benvenuto?persona=p2     the same first launch for the partner of couple mode
 */
export const MUSCLE_MODES = ['overview', 'done', 'plan'] as const;
export type MuscleMode = (typeof MUSCLE_MODES)[number];
export const ONBOARDING_STEPS = ['safety', 'test'] as const;
export type OnboardingStep = (typeof ONBOARDING_STEPS)[number];

export type Route =
  | { name: 'plan' }
  | { name: 'session'; sessionId: string }
  | { name: 'allenamento'; sessionId: string }
  | { name: 'coppia'; sessionId: string }
  | { name: 'cardio' }
  | { name: 'stretching' }
  | { name: 'progress' }
  | { name: 'exercises'; mode?: MuscleMode; muscle?: MuscleId }
  | { name: 'body' }
  | { name: 'settings' }
  | { name: 'profilo' }
  | { name: 'partner' }
  | { name: 'modifica' }
  | { name: 'schede' }
  | { name: 'benvenuto'; step?: OnboardingStep; person?: 'p2' };

export type TabName = 'plan' | 'progress' | 'exercises' | 'body';

export const TABS: readonly TabName[] = ['plan', 'progress', 'exercises', 'body'];

/** The tab a route belongs to, if any. Sessions and cardio are part of the plan; settings have no tab. */
export function tabOf(route: Route): TabName | undefined {
  if (
    route.name === 'session' ||
    route.name === 'allenamento' ||
    route.name === 'coppia' ||
    route.name === 'cardio' ||
    route.name === 'stretching'
  )
    return 'plan';
  return route.name === 'settings' ||
    route.name === 'schede' ||
    route.name === 'profilo' ||
    route.name === 'partner' ||
    route.name === 'modifica' ||
    route.name === 'benvenuto'
    ? undefined
    : route.name;
}

function oneOf<T extends string>(values: readonly T[], value: string | null): T | undefined {
  return values.find((candidate) => candidate === value);
}

export function parseRoute(hash: string): Route {
  const [path = '', query = ''] = hash.replace(/^#\/?/, '').split('?');
  const [name, param] = path.split('/').map(decodeURIComponent);
  const params = new URLSearchParams(query);

  switch (name) {
    case 'session':
      return param && isIsoDate(param) ? { name: 'session', sessionId: param } : { name: 'plan' };
    case 'allenamento':
    case 'coppia':
      return param && isIsoDate(param) ? { name, sessionId: param } : { name: 'plan' };
    case 'cardio':
    case 'stretching':
    case 'progress':
    case 'body':
    case 'settings':
    case 'schede':
    case 'profilo':
    case 'partner':
    case 'modifica':
      return { name };
    case 'benvenuto': {
      const step = oneOf(ONBOARDING_STEPS, params.get('step'));
      const route: Route = { name };
      if (step) route.step = step;
      if (params.get('persona') === 'p2') route.person = 'p2';
      return route;
    }
    case 'exercises': {
      const route: Route = { name: 'exercises' };
      const mode = oneOf(MUSCLE_MODES, params.get('mode'));
      const muscle = oneOf(MUSCLE_IDS, params.get('muscle'));
      if (mode) route.mode = mode;
      if (muscle) route.muscle = muscle;
      return route;
    }
    default:
      return { name: 'plan' };
  }
}

export function routeHref(route: Route): string {
  switch (route.name) {
    case 'session':
    case 'allenamento':
    case 'coppia':
      return `#/${route.name}/${encodeURIComponent(route.sessionId)}`;
    case 'benvenuto': {
      const params = new URLSearchParams();
      if (route.step) params.set('step', route.step);
      if (route.person) params.set('persona', route.person);
      const query = params.toString();
      return query ? `#/benvenuto?${query}` : '#/benvenuto';
    }
    case 'exercises': {
      const params = new URLSearchParams();
      if (route.mode) params.set('mode', route.mode);
      if (route.muscle) params.set('muscle', route.muscle);
      const query = params.toString();
      return query ? `#/exercises?${query}` : '#/exercises';
    }
    default:
      return `#/${route.name}`;
  }
}

/** Goes to a route. `replace` swaps the current history entry instead of adding one. */
export function navigate(route: Route, options: { replace?: boolean } = {}): void {
  const href = routeHref(route);
  if (options.replace) {
    history.replaceState(null, '', href);
    // replaceState does not fire hashchange, so listeners are told by hand.
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  } else {
    window.location.hash = href;
  }
}

function subscribe(listener: () => void): () => void {
  window.addEventListener('hashchange', listener);
  return () => window.removeEventListener('hashchange', listener);
}

function currentHash(): string {
  return window.location.hash;
}

/** The current route, re-rendering the component when the hash changes. */
export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribe, currentHash);
  return parseRoute(hash);
}
