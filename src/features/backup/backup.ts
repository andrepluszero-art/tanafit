import type { IsoDate } from '@/engine';
import { shareFile } from '@/lib/shareFile';
import { actions, backupFilename, createBackup } from '@/store';

const WEEK_MS = 7 * 86_400_000;

/** A backup is due when none was ever made or the last one is over a week old. */
export function isBackupDue(lastBackupAt: number | null, now: number): boolean {
  return lastBackupAt === null || now - lastBackupAt > WEEK_MS;
}

/** Builds the backup file and shares or downloads it; remembers the time unless cancelled. */
export async function shareBackup(today: IsoDate): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const backup = await createBackup();
  const file = new File([JSON.stringify(backup)], backupFilename(today), {
    type: 'application/json',
  });
  const result = await shareFile(file);
  if (result !== 'cancelled') actions.markBackedUp(Date.now());
  return result;
}
