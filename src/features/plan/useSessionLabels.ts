import { useTranslation } from 'react-i18next';

import { type LoadedSession, sessionPhase } from '@/engine';
import { useAppStore } from '@/store';

/** Localized names for a session: its template, the focus of the day and its phase. */
export function useSessionLabels() {
  const { t } = useTranslation();
  const customPlan = useAppStore((store) => store.state.customPlan);
  type Labeled = Pick<LoadedSession, 'template'>;
  // Personal days are named by the user and have no focus line.
  const own = (session: Labeled) =>
    session.template.startsWith('C')
      ? (customPlan.find((day) => `C${day.weekday}` === session.template)?.name ?? '')
      : null;
  const name = (session: Labeled) => own(session) ?? t(`templates.${session.template}.name`);
  const focus = (session: Labeled) =>
    own(session) === null ? t(`templates.${session.template}.focus`) : '';
  return {
    name,
    focus,
    /** "Full body A · Squat & chest press focus" */
    title: (session: Labeled) => [name(session), focus(session)].filter(Boolean).join(' · '),
    phase: (session: Pick<LoadedSession, 'deload' | 'rir'>) => t(`phase.${sessionPhase(session)}`),
    /** "Working · 2 in reserve" or "Deload · fewer sets, lighter weights" */
    effort: (session: Pick<LoadedSession, 'deload' | 'rir'>) => {
      const phase = t(`phase.${sessionPhase(session)}`);
      return session.deload
        ? t('plan.phaseDeload', { phase })
        : t('plan.phaseRir', { phase, rir: session.rir });
    },
  };
}
