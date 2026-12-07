import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Banner } from '@/components/Banner';
import { Button, ButtonLink } from '@/components/Button';
import { Page } from '@/components/Layout';
import { Panel } from '@/components/Panel';
import { Section } from '@/components/Section';
import { addDays, countInWeek, weekStart } from '@/engine';
import { RetestReminder } from '@/features/onboarding/RetestReminder';
import { PersonProvider } from '@/features/person/PersonProvider';
import { PersonSelect } from '@/features/person/PersonSelect';
import { useCoupleOpenSession } from '@/features/person/useCouple';
import { useViewed } from '@/features/person/usePerson';
import { AnnounceDialog } from '@/features/social/AnnounceDialog';
import { ShareSheet } from '@/features/social/ShareSheet';
import { useFormat } from '@/i18n/useFormat';
import { routeHref } from '@/lib/router';
import { useToday } from '@/lib/useToday';
import { weeklyKind } from '@/social/messages';
import { firstMissed, nextSession, useAppStore, usePlan } from '@/store';

import { BlockCard } from './BlockCard';
import { Celebration } from './Celebration';
import { MissedBanner } from './MissedBanner';
import { NextBlockPanel } from './NextBlockPanel';
import { PartnerPlan } from './PartnerPlan';
import styles from './PlanScreen.module.css';
import { TodayHero } from './TodayHero';
import { VolumePanel } from './VolumePanel';
import { WeekList } from './WeekList';
import { WeekStrip } from './WeekStrip';

/** The owner's plan, or the partner's pair plan while a partner is active and chosen. */
export function PlanScreen() {
  const viewed = useViewed();
  return (
    <>
      {viewed === 'p2' ? (
        <PersonProvider person="p2">
          <PartnerPlan />
        </PersonProvider>
      ) : (
        <OwnPlan />
      )}
      <Celebration />
    </>
  );
}

function OwnPlan() {
  const { t } = useTranslation();
  const today = useToday();
  const { plan, volume } = usePlan();
  const setupDone = useAppStore((store) => store.state.setupDone);
  const format = useFormat();
  // A plan made mid-week starts on the next Monday: said once, so the empty days are not a puzzle.
  const start = useAppStore((store) => store.state.schedule.start);
  const upcoming = useAppStore((store) => nextSession(plan.sessions, store.state, today));
  const active = useAppStore((store) => store.state.active);
  const together = useCoupleOpenSession();
  const planMode = useAppStore((store) => store.state.planMode);
  const missed = useAppStore((store) => firstMissed(plan.sessions, store.state, today));
  const workouts = useAppStore((store) => store.workouts);
  const lastWeeklyFor = useAppStore((store) => store.state.social.lastWeeklyFor);
  const [summary, setSummary] = useState(false);
  const [announcing, setAnnouncing] = useState(false);
  // From Sunday 18:00 for this week; on Monday still for the week just ended. Once per week.
  const now = new Date();
  const monday = now.getDay() === 1 ? addDays(weekStart(today), -7) : weekStart(today);
  // Only for someone who has trained at least once: a brand-new user has nothing to tell.
  const weeklyDue =
    workouts.length > 0 &&
    (now.getDay() === 1 || (now.getDay() === 0 && now.getHours() >= 18)) &&
    lastWeeklyFor !== monday;
  const count = countInWeek(
    workouts.map((w) => w.date),
    monday,
  );

  return (
    <Page>
      <div className={styles.titleRow}>
        <p className={styles.title}>{t('nav.plan')}</p>
        <ButtonLink size="sm" href={routeHref({ name: 'modifica' })}>
          {t('plan.edit.open')}
        </ButtonLink>
      </div>
      <PersonSelect />
      <RetestReminder />
      {!setupDone && (
        <Banner
          actions={
            <>
              <ButtonLink size="sm" href={routeHref({ name: 'profilo' })}>
                {t('plan.sample.cta')}
              </ButtonLink>
              <ButtonLink size="sm" href={routeHref({ name: 'modifica' })}>
                {t('plan.sample.edit')}
              </ButtonLink>
            </>
          }
        >
          <strong>{t('plan.sample.title')}</strong> {t('plan.sample.body')}
          <br />
          <a href={routeHref({ name: 'settings' })}>{t('backup.newPhone')}</a>
        </Banner>
      )}

      {active && (
        <Banner
          role="status"
          tone="info"
          actions={
            <ButtonLink
              size="sm"
              href={routeHref(
                active.kind === 'strength' && active.sessionId
                  ? {
                      name: together === active.sessionId ? 'coppia' : 'allenamento',
                      sessionId: active.sessionId,
                    }
                  : { name: 'cardio' },
              )}
            >
              {t('workout.resume')}
            </ButtonLink>
          }
        >
          <strong>{t('workout.inProgress')}</strong>
        </Banner>
      )}

      {weeklyDue && (
        <Banner
          role="status"
          tone="info"
          actions={
            <Button size="sm" onClick={() => setSummary(true)}>
              {t('social.weekly.cta')}
            </Button>
          }
        >
          <strong>{t('social.weekly.title')}</strong> {t('social.weekly.body')}
        </Banner>
      )}
      {summary && (
        <ShareSheet
          kind={weeklyKind(count)}
          context={{ count }}
          weeklyFor={monday}
          onClose={() => setSummary(false)}
        />
      )}

      {announcing && <AnnounceDialog onClose={() => setAnnouncing(false)} />}

      {plan.sessions.length === 0 ? (
        <Panel>
          <p>{planMode === 'custom' ? t('plan.emptyCustom') : t('plan.empty')}</p>
          {planMode === 'custom' ? (
            <ButtonLink href={routeHref({ name: 'schede' })}>{t('plan.editCustom')}</ButtonLink>
          ) : (
            <ButtonLink href={routeHref({ name: 'modifica' })}>{t('plan.edit.open')}</ButtonLink>
          )}
        </Panel>
      ) : (
        <>
          {missed && (
            <MissedBanner session={missed} sessions={plan.sessions} today={today} context="plan" />
          )}

          {today < start && (
            <p className={styles.startsLater}>
              {t('plan.startsLater', { date: format.date(start, 'dayMonth') })}
            </p>
          )}

          {upcoming ? (
            <TodayHero session={upcoming} sessions={plan.sessions} today={today} />
          ) : (
            <Section title={t('plan.blockDone.title')} description={t('plan.blockDone.body')} />
          )}

          {planMode === 'custom' && (
            <ButtonLink block href={routeHref({ name: 'schede' })}>
              {t('plan.editCustom')}
            </ButtonLink>
          )}

          <Button block onClick={() => setAnnouncing(true)}>
            {t('social.announce.open')}
          </Button>

          <ButtonLink block href={routeHref({ name: 'cardio' })}>
            {t('workout.cardio.title')}
          </ButtonLink>

          <ButtonLink block href={routeHref({ name: 'stretching' })}>
            {t('stretching.title')}
          </ButtonLink>

          <BlockCard sessions={plan.sessions} today={today} />
          <WeekStrip sessions={plan.sessions} today={today} />
          <VolumePanel volume={volume} />

          <h2 id="all-sessions" className={styles.heading}>
            {t('plan.allSessions')}
          </h2>
          <WeekList sessions={plan.sessions} today={today} />
          <NextBlockPanel sessions={plan.sessions} today={today} />
        </>
      )}
    </Page>
  );
}
