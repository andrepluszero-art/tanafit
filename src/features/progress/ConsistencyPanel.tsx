import { useTranslation } from 'react-i18next';

import { BarList } from '@/components/BarList';
import { TsChart } from '@/components/chart/TsChart';
import { Muted, Stack } from '@/components/Layout';
import { Panel } from '@/components/Panel';
import { Stat, StatGrid } from '@/components/Stat';
import {
  addDays,
  calendarDays,
  type IsoDate,
  streakWeeks,
  weeklyCounts,
  weekStart,
} from '@/engine';
import { useFormat } from '@/i18n/useFormat';
import { cx } from '@/lib/cx';
import { useToday } from '@/lib/useToday';
import { useAppStore } from '@/store';

import styles from './ConsistencyPanel.module.css';

const BAR_WEEKS = 12;
const HEAT_WEEKS = 26;

/** Consistency and effort over time: weekly bars, streak, calendar heatmap, trends. */
export function ConsistencyPanel() {
  const { t } = useTranslation();
  const format = useFormat();
  const today = useToday();
  const workouts = useAppStore((store) => store.workouts);
  if (workouts.length === 0) return null;

  const weeks = weeklyCounts(workouts, addDays(weekStart(today), -7 * (BAR_WEEKS - 1)), today);
  const max = Math.max(1, ...weeks.map((w) => w.count));
  const gridStart = addDays(weekStart(today), -7 * (HEAT_WEEKS - 1));
  const days = calendarDays(workouts, gridStart, today);
  const cells: IsoDate[] = Array.from({ length: HEAT_WEEKS * 7 }, (_, i) => addDays(gridStart, i));
  const sorted = [...workouts].sort((a, b) => a.startedAt - b.startedAt);
  const trend = (key: 'minutes' | 'kcal' | 'rpe') =>
    sorted.flatMap((w) => {
      const value = w[key];
      return value === null ? [] : [[w.date, value] as const];
    });

  return (
    <Panel className={styles.panel} aria-label={t('consistency.title')}>
      <Stack gap={4}>
        <StatGrid look="wells">
          <Stat
            label={t('consistency.streak')}
            value={t('consistency.weeks', { count: streakWeeks(workouts, today) })}
          />
        </StatGrid>

        <Stack gap={2}>
          <h2 className={styles.heading}>{t('consistency.perWeek')}</h2>
          <BarList
            max={max}
            rows={weeks.map((w) => ({
              id: w.week,
              label: format.date(w.week, 'dayMonth'),
              value: w.count,
              valueText: String(w.count),
              tier: w.count === 0 ? 0 : 3,
            }))}
          />
        </Stack>

        <Stack gap={2}>
          <h2 className={styles.heading}>{t('consistency.calendar')}</h2>
          <div
            className={styles.heat}
            role="img"
            aria-label={t('consistency.calendarLabel', {
              count: Object.values(days).reduce((a, b) => a + b, 0),
            })}
          >
            {cells.map((date) => (
              <span
                key={date}
                className={cx(
                  styles.cell,
                  date > today && styles.future,
                  !!days[date] && styles.on,
                )}
              />
            ))}
          </div>
        </Stack>

        {(['minutes', 'kcal', 'rpe'] as const).map((key) => (
          <Stack gap={1} key={key}>
            <h2 className={styles.heading}>{t(`consistency.${key}`)}</h2>
            <TsChart
              size="sm"
              label={t('consistency.chartLabel', { name: t(`consistency.${key}`) })}
              series={[{ points: trend(key), kind: 'solid' }]}
            />
          </Stack>
        ))}
        <Muted small>{t('consistency.hint')}</Muted>
      </Stack>
    </Panel>
  );
}
