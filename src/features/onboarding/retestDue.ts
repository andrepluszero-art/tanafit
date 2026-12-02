import { addDays, diffDays, type FitnessTestResult, type IsoDate } from '@/engine';

const RETEST_AFTER_DAYS = 42; // 6 weeks: plan Task 1.6
const DAYS_PER_WEEK = 7;

/** True at the end of the block, or 6 weeks after the last test, whichever comes first. Never mandatory. */
export function retestDue(
  test: Pick<FitnessTestResult, 'date'> | null,
  schedule: { start: IsoDate; weeks: number },
  today: IsoDate,
): boolean {
  if (test === null) return false;
  const blockEnd = addDays(schedule.start, schedule.weeks * DAYS_PER_WEEK);
  return (
    diffDays(test.date, today) >= RETEST_AFTER_DAYS || (today >= blockEnd && test.date < blockEnd)
  );
}
