import { useRef } from 'react';
import { useTranslation } from 'react-i18next';

import { Button, ButtonLink } from '@/components/Button';
import { Chip } from '@/components/Chip';
import { Icon } from '@/components/Icon';
import { Eyebrow, Row } from '@/components/Layout';
import { Stat, StatGrid } from '@/components/Stat';
import { type EquipmentId, exercisePhotoUrl, hasPhoto } from '@/data';
import type { IsoDate, LoadedSession } from '@/engine';
import { PersonBadge } from '@/features/person/PersonBadge';
import { useCouple, useCoupleOpenSession, useCoupleSkipped } from '@/features/person/useCouple';
import { usePeople } from '@/features/person/usePerson';
import { useFormat } from '@/i18n/useFormat';
import { routeHref } from '@/lib/router';
import { useElementWidth } from '@/lib/useElementWidth';
import { actionsFor, CATALOG, sessionProgress, useAppStore } from '@/store';

import { TodayChange } from './TodayChange';
import styles from './TodayHero.module.css';
import { useSessionLabels } from './useSessionLabels';

/**
 * Photo tiles shrink on a narrow row, down to this side in pixels, with this
 * gap between them: as in the styles.
 */
const TILE_MIN = 44;
const TILE_GAP = 8;
/** How many tiles are shown until the width of the row is known. */
const DEFAULT_TILES = 5;

/**
 * How many exercise photos fit a row of the given width. Every photo is shown
 * when there is room; otherwise the last tile that fits becomes the "+N" tile.
 */
function visiblePhotos(count: number, width: number): number {
  const tiles = width > 0 ? Math.floor((width + TILE_GAP) / (TILE_MIN + TILE_GAP)) : DEFAULT_TILES;
  return count <= tiles ? count : Math.max(1, tiles - 1);
}

/** The next workout: what it is, how long it takes, and the one button that starts it. */
export function TodayHero({
  session,
  sessions,
  today,
}: {
  session: LoadedSession;
  sessions: readonly LoadedSession[];
  today: IsoDate;
}) {
  const { t } = useTranslation();
  const format = useFormat();
  const labels = useSessionLabels();
  const equipment = useAppStore((store) => store.state.equipment);
  const started = useAppStore((store) => sessionProgress(session, store.setLogs).done > 0);
  const together = useCoupleOpenSession() === session.id;
  const partner = useCouple(session, today, started);
  const withoutPartner = useCoupleSkipped(session, today, started);
  const people = usePeople();
  const thumbs = useRef<HTMLUListElement>(null);
  const thumbsWidth = useElementWidth(thumbs);

  const exercises = session.items.flatMap((item) => CATALOG.byId.get(item.exerciseId) ?? []);
  const totalSets = session.items.reduce((sum, item) => sum + item.sets, 0);
  // Exercises with no photo take no tile: the row and its "+N" count only those with one.
  const withPhoto = exercises.filter((exercise) => hasPhoto(exercise.id));
  const photos = visiblePhotos(withPhoto.length, thumbsWidth);

  // The gear this session actually needs, from the alternative the user owns.
  const gear = new Set<EquipmentId>();
  for (const exercise of exercises) {
    const owned = exercise.equipment.find((items) => items.every((id) => equipment[id]));
    owned?.forEach((id) => gear.add(id));
  }
  const gearText = [...gear].map((id) => t(`equipment.${id}.inline`)).join(', ');

  const when = session.date === today ? t('plan.hero.today') : format.date(session.date);
  const eyebrow = [
    when,
    t('plan.hero.week', { week: session.week + 1 }),
    labels.phase(session),
  ].join(' · ');

  return (
    <section className={styles.hero} aria-labelledby="next-session-title">
      <div className={styles.top}>
        <Eyebrow accent>{eyebrow}</Eyebrow>
        {!session.deload && (
          <Chip kind="data" className={styles.rir}>
            {t('plan.hero.rirChip', { rir: session.rir })}
          </Chip>
        )}
      </div>
      {partner && (
        <div className={styles.couple}>
          <p className={styles.coupleTitle}>{t('pair.today.title')}</p>
          <Row gap={3}>
            <PersonBadge person={people.me} />
            <PersonBadge person={partner} />
          </Row>
        </div>
      )}
      <div>
        <h1 id="next-session-title" className={styles.title}>
          {labels.name(session)}
        </h1>
        <p className={styles.focus}>
          {[labels.focus(session), gearText].filter(Boolean).join(' · ')}
        </p>
      </div>
      <ul
        ref={thumbs}
        className={styles.thumbs}
        aria-label={t('units.exercises', { count: exercises.length })}
      >
        {withPhoto.slice(0, photos).map((exercise) => (
          <li key={exercise.id}>
            <img
              className={styles.thumb}
              src={exercisePhotoUrl(exercise.id, 0)}
              alt={format.exercise(exercise, equipment)}
              loading="lazy"
            />
          </li>
        ))}
        {withPhoto.length > photos && (
          <li className={styles.more}>
            {t('plan.hero.more', { count: withPhoto.length - photos })}
          </li>
        )}
      </ul>
      <StatGrid columns={3} look="wells">
        <Stat
          value={exercises.length}
          label={t('plan.hero.exercises', { count: exercises.length })}
        />
        <Stat value={totalSets} label={t('plan.hero.workingSets', { count: totalSets })} />
        <Stat
          value={t('plan.hero.minutes', { minutes: session.minutes })}
          label={t('plan.hero.withRest')}
        />
      </StatGrid>
      <p className={styles.summary}>
        {t(session.date === today ? 'plan.today.summary' : 'plan.today.next', {
          name: labels.name(session),
          date: format.date(session.date),
          minutes: session.minutes,
          count: exercises.length,
        })}
      </p>
      {partner ? (
        <>
          <ButtonLink
            variant="primary"
            block
            href={routeHref({ name: 'coppia', sessionId: session.id })}
          >
            <Icon name="play" />
            {t(together ? 'plan.hero.resume' : 'pair.today.start')}
          </ButtonLink>
          {!together && (
            <ButtonLink
              block
              href={routeHref({ name: 'allenamento', sessionId: session.id })}
              // The partner's session of the day is skipped: it changes none of their loads or levels.
              onClick={() => actionsFor('p2').skipSession(session.id)}
            >
              {t('pair.today.solo')}
            </ButtonLink>
          )}
        </>
      ) : (
        <ButtonLink
          variant="primary"
          block
          href={routeHref({ name: 'allenamento', sessionId: session.id })}
        >
          <Icon name="play" />
          {t(started ? 'plan.hero.resume' : 'plan.hero.start')}
        </ButtonLink>
      )}
      {withoutPartner && (
        <Button block variant="ghost" onClick={() => actionsFor('p2').unskipSession(session.id)}>
          {t('pair.today.undo', { name: people.p2?.name ?? '' })}
        </Button>
      )}
      <TodayChange current={session} sessions={sessions} today={today} />
    </section>
  );
}
