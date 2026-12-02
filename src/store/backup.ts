import { z } from 'zod';

import type { IsoDate } from '@/engine';

import { migrateState, StateFormatError } from './migrations';
import { fromSetLogs, type FullData, toSetLogs } from './persistence';
import { loadPhotos, resetPhotos } from './photos';
import { HistoryEntrySchema, PhotoSchema, SetLogSchema, WorkoutLogSchema } from './schema';
import { flushStore, getPersistence, restoreData, useAppStore } from './store';

/** Version of the backup file layout (not of the state inside it). */
export const BACKUP_FORMAT = 3;

const BackupSchema = z.object({
  app: z.literal('tanafit'),
  format: z.literal(BACKUP_FORMAT),
  /** The person the rows belong to (the rows themselves carry no id). */
  personId: z.string().min(1),
  exportedAt: z.string(),
  /** Validated and migrated separately, because it may be an older version. */
  state: z.unknown(),
  history: z.array(HistoryEntrySchema),
  setLogs: z.array(SetLogSchema),
  workouts: z.array(WorkoutLogSchema),
  photos: z.array(PhotoSchema),
});

export type BackupFile = z.infer<typeof BackupSchema>;

export type ParsedBackup = {
  data: FullData;
  /** When the backup was made, if the file says so. */
  exportedAt: string | null;
  summary: { sessions: number; measurements: number; photos: number };
};

export type BackupErrorReason = 'invalid' | 'tooNew' | 'oldVersion';

export class BackupError extends Error {
  override name = 'BackupError';
  constructor(readonly reason: BackupErrorReason) {
    super(
      {
        tooNew: 'The backup is from a newer app version',
        oldVersion: 'The backup is from a previous app version',
        invalid: 'Not a backup file',
      }[reason],
    );
  }
}

export function backupFilename(date: IsoDate): string {
  return `tanafit-backup-${date}.json`;
}

/** Collects everything stored on the device into one backup object. */
export async function createBackup(now: Date = new Date()): Promise<BackupFile> {
  await flushStore();
  const { state, history, setLogs, workouts } = useAppStore.getState();
  return {
    app: 'tanafit',
    format: BACKUP_FORMAT,
    personId: state.personId,
    exportedAt: now.toISOString(),
    state,
    history,
    setLogs: fromSetLogs(setLogs),
    workouts,
    photos: await getPersistence().listPhotos(),
  };
}

function summarize(data: FullData): ParsedBackup['summary'] {
  return {
    sessions: Object.keys(data.state.done).length,
    measurements: new Set(
      [...data.state.bodyWeights, ...data.state.measurements].map((entry) => entry.date),
    ).size,
    photos: data.photos.length,
  };
}

/**
 * Reads the text of a backup file and validates it. Accepts TanaFit backups
 * (whose state is migrated to the current version). Throws {@link BackupError} for anything else.
 */
export function parseBackup(text: string): ParsedBackup {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new BackupError('invalid');
  }

  const parsed = BackupSchema.safeParse(raw);
  if (!parsed.success) {
    const format = (raw as { app?: unknown; format?: unknown } | null)?.format;
    const fromTanaFit = (raw as { app?: unknown } | null)?.app === 'tanafit';
    const reason =
      !fromTanaFit || typeof format !== 'number'
        ? 'invalid'
        : format > BACKUP_FORMAT
          ? 'tooNew'
          : format < BACKUP_FORMAT
            ? 'oldVersion'
            : 'invalid';
    throw new BackupError(reason);
  }

  let state;
  try {
    state = migrateState(parsed.data.state);
  } catch (error) {
    const newer = error instanceof StateFormatError && error.message.includes('newer version');
    const old = error instanceof StateFormatError && error.message.includes('previous version');
    throw new BackupError(newer ? 'tooNew' : old ? 'oldVersion' : 'invalid');
  }

  const data: FullData = {
    state,
    history: parsed.data.history,
    setLogs: toSetLogs(parsed.data.setLogs),
    workouts: parsed.data.workouts,
    photos: parsed.data.photos,
  };
  return { data, exportedAt: parsed.data.exportedAt, summary: summarize(data) };
}

/** Replaces the stored data with a parsed backup and reloads the photos. */
export async function restoreBackup(backup: ParsedBackup): Promise<void> {
  await restoreData(backup.data);
  resetPhotos();
  await loadPhotos({ force: true });
}
