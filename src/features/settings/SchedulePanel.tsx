import { useTranslation } from 'react-i18next';

import { ButtonLink } from '@/components/Button';
import { CheckChip } from '@/components/CheckChip';
import { Field, Input } from '@/components/Field';
import { Fieldset } from '@/components/Fieldset';
import { Grid } from '@/components/Grid';
import { Section } from '@/components/Section';
import { Segmented } from '@/components/Segmented';
import { FOCUS_GROUPS, type FocusGroup, isIsoDate, MAX_FOCUS } from '@/engine';
import { useFormat } from '@/i18n/useFormat';
import { routeHref } from '@/lib/router';
import { actions, PLAN_WEEKS, SESSION_MINUTES, useAppStore } from '@/store';

import { PairDays } from './PairDays';

/** `basic`: only the days and the length of a session (the first launch). */
export function SchedulePanel({ basic = false }: { basic?: boolean }) {
  const { t } = useTranslation();
  const format = useFormat();
  const schedule = useAppStore((store) => store.state.schedule);
  const planMode = useAppStore((store) => store.state.planMode);
  const focus = useAppStore((store) => store.state.focus);
  const weekdays = format.weekdays();

  return (
    <Section title={t('settings.schedule.title')}>
      {!basic && (
        <Segmented
          legend={t('settings.schedule.mode')}
          showLegend
          value={planMode}
          onChange={(mode) => actions.setPlanMode(mode)}
          options={[
            { value: 'auto', label: t('settings.schedule.modeAuto') },
            { value: 'custom', label: t('settings.schedule.modeCustom') },
          ]}
        />
      )}
      {!basic && planMode === 'custom' && (
        <ButtonLink href={routeHref({ name: 'schede' })}>
          {t('settings.schedule.editPlan')}
        </ButtonLink>
      )}
      {!basic && planMode === 'auto' && (
        <Fieldset legend={t('settings.schedule.focus')}>
          <Grid>
            {(Object.keys(FOCUS_GROUPS) as FocusGroup[]).map((group) => (
              <CheckChip
                key={group}
                checked={focus.includes(group)}
                disabled={!focus.includes(group) && focus.length >= MAX_FOCUS}
                onChange={(on) =>
                  actions.setFocus(on ? [...focus, group] : focus.filter((g) => g !== group))
                }
              >
                {t(`settings.schedule.focusGroups.${group}`)}
              </CheckChip>
            ))}
          </Grid>
          <p>{t('settings.schedule.focusHint', { count: MAX_FOCUS })}</p>
        </Fieldset>
      )}
      <Fieldset
        legend={`${t('settings.schedule.days')} · ${t('settings.schedule.perWeek', { count: schedule.days.length })}`}
      >
        <Grid kind="week">
          {weekdays.map((name, day) => (
            <CheckChip
              key={name}
              checked={schedule.days.includes(day)}
              onChange={() => actions.toggleTrainingDay(day)}
            >
              {name}
            </CheckChip>
          ))}
        </Grid>
      </Fieldset>
      {!basic && <PairDays />}
      <Field
        label={
          <>
            {t('settings.schedule.minutes')}:{' '}
            <output>{t('units.minutes', { value: schedule.minutes })}</output>
          </>
        }
      >
        {(control) => (
          <Input
            {...control}
            type="range"
            min={SESSION_MINUTES.min}
            max={SESSION_MINUTES.max}
            step={SESSION_MINUTES.step}
            value={schedule.minutes}
            onChange={(event) => actions.setSessionMinutes(Number(event.target.value))}
          />
        )}
      </Field>
      {!basic && (
        <>
          <Grid>
            <Field label={t('settings.schedule.start')}>
              {(control) => (
                <Input
                  {...control}
                  type="date"
                  value={schedule.start}
                  onChange={(event) => {
                    if (isIsoDate(event.target.value))
                      actions.setPlanShape({ start: event.target.value });
                  }}
                />
              )}
            </Field>
          </Grid>
          <Segmented
            legend={t('settings.schedule.length')}
            showLegend
            value={schedule.weeks}
            onChange={(weeks) => actions.setPlanShape({ weeks })}
            options={PLAN_WEEKS.map((weeks) => ({
              value: weeks,
              label: t('units.weeks', { count: weeks }),
            }))}
          />
          <Segmented
            legend={t('settings.schedule.deload')}
            showLegend
            value={schedule.deload}
            onChange={(deload) => actions.setPlanShape({ deload })}
            options={[
              { value: true, label: t('settings.schedule.deloadOn') },
              { value: false, label: t('settings.schedule.deloadOff') },
            ]}
          />
        </>
      )}
    </Section>
  );
}
