import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/Button';
import { Dialog } from '@/components/Dialog';
import { Field, Input } from '@/components/Field';
import { Stack } from '@/components/Layout';
import { Panel } from '@/components/Panel';
import { Segmented } from '@/components/Segmented';
import { addDays, diffDays, type IsoDate } from '@/engine';
import { useSessionLabels } from '@/features/plan/useSessionLabels';
import { useFormat } from '@/i18n/useFormat';
import { downloadFile } from '@/lib/download';
import { buildIcs } from '@/lib/ics';
import { useToday } from '@/lib/useToday';
import { nextSession, useAppStore, usePlan } from '@/store';

import { ShareSheet } from './ShareSheet';

const REMINDERS = [15, 30, 60] as const;

/** Picks day, time and topic of the next workout, then offers the message and a calendar event. */
export function AnnounceDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const format = useFormat();
  const labels = useSessionLabels();
  const today = useToday();
  const { plan } = usePlan();
  const upcoming = useAppStore((store) => nextSession(plan.sessions, store.state, today));
  const minutes = useAppStore((store) => store.state.schedule.minutes);
  const [date, setDate] = useState<IsoDate>(addDays(today, 1));
  const [time, setTime] = useState('18:30');
  const [what, setWhat] = useState(() => (upcoming ? labels.name(upcoming) : ''));
  const [alarm, setAlarm] = useState<(typeof REMINDERS)[number]>(30);
  const [announcing, setAnnouncing] = useState(false);

  const offset = diffDays(today, date);
  const day =
    offset === 0
      ? t('social.announce.today')
      : offset === 1
        ? t('social.announce.tomorrow')
        : format.date(date, 'long');

  const addToCalendar = () => {
    const [y = 0, m = 1, d = 1] = date.split('-').map(Number);
    const [hh = 0, mm = 0] = time.split(':').map(Number);
    const title = what ? t('social.announce.eventWhat', { what }) : t('social.announce.event');
    const ics = buildIcs({
      uid: `${Date.now()}@tanafit`,
      title,
      start: new Date(y, m - 1, d, hh, mm),
      minutes,
      alarmMinutesBefore: alarm,
      now: new Date(),
    });
    // Download, not share: the iOS share sheet has no Calendar for .ics files.
    downloadFile(new Blob([ics], { type: 'text/calendar' }), 'tanafit-allenamento.ics');
  };

  if (announcing) {
    return (
      <ShareSheet
        kind="announce"
        context={{ day, time, ...(what && { what }) }}
        extra={
          <Button block onClick={addToCalendar}>
            {t('social.announce.calendar')}
          </Button>
        }
        onClose={onClose}
      />
    );
  }

  return (
    <Dialog title={t('social.announce.title')} onClose={onClose}>
      <Panel>
        <Stack>
          <Field label={t('social.announce.date')}>
            {(control) => (
              <Input
                {...control}
                type="date"
                min={today}
                value={date}
                onChange={(event) => setDate(event.target.value || today)}
              />
            )}
          </Field>
          <Field label={t('social.announce.time')}>
            {(control) => (
              <Input
                {...control}
                type="time"
                value={time}
                onChange={(event) => setTime(event.target.value || '18:30')}
              />
            )}
          </Field>
          <Field label={t('social.announce.what')}>
            {(control) => (
              <Input
                {...control}
                maxLength={40}
                value={what}
                onChange={(event) => setWhat(event.target.value)}
              />
            )}
          </Field>
          <Segmented
            legend={t('social.announce.reminder')}
            showLegend
            value={alarm}
            onChange={setAlarm}
            options={REMINDERS.map((value) => ({
              value,
              label: t('social.announce.minutesBefore', { count: value }),
            }))}
          />
          <Button variant="primary" block onClick={() => setAnnouncing(true)}>
            {t('social.announce.go')}
          </Button>
        </Stack>
      </Panel>
    </Dialog>
  );
}
