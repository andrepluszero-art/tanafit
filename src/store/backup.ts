import { z } from 'zod';

import type { IsoDate } from '@/engine';

import { migrateState, StateFormatError } from './migrations';
import { fromSetLogs, type FullData, toSetLogs } from './persistence';
import { loadPhotos, resetPhotos } from './photos';
import {
  type AppState,
  HistoryEntrySchema,
  PhotoSchema,
  SetLogSchema,
  WorkoutLogSchema,
} from './schema';
import {
  flushStore,
  getPartnerPersistence,
  getPersistence,
  restoreData,
  useAppStore,
} from './store';

/** Version of the backup file layout (not of the state inside it). */
export const BACKUP_FORMAT = 4;
/** The oldest layout that can still be imported (one person, no couple mode). */
const OLDEST_FORMAT = 3;

const PersonBackupSchema = z.object({
  /** The person the rows belong to (the rows themselves carry no id). */
  personId: z.string().min(1),
  /** Validated and migrated separately, because it may be an older version. */
  state: z.unknown(),
  history: z.array(HistoryEntrySchema),
  setLogs: z.array(SetLogSchema),
  workouts: z.array(WorkoutLogSchema),
  photos: z.array(PhotoSchema),
});

/** Format 4: one person, or two with couple mode (`me` and `p2`). */
const BackupSchema = z.object({
  app: z.literal('tanafit'),
  format: z.literal(BACKUP_FORMAT),
  exportedAt: z.string(),
  people: z.array(PersonBackupSchema).min(1).max(2),
});

/** Format 3: the single person's data at the top level. Still imported. */
const BackupV3Schema = PersonBackupSchema.extend({
  app: z.literal('tanafit'),
  format: z.literal(3),
  exportedAt: z.string(),
});

export type BackupFile = z.infer<typeof BackupSchema>;

export type ParsedBackup = {
  /** The owner of the phone (person `me`). */
  data: FullData;
  /**
   * The partner's data of couple mode. `null`: the backup has no partner, so the partner on the
   * device is deleted on restore. Absent (a format 3 file): the partner on the device is left alone.
   */
  partner?: FullData | null;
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
  const { state, history, setLogs, workouts, partner } = useAppStore.getState();
  const people: BackupFile['people'] = [
    {
      personId: state.personId,
      state,
      history,
      setLogs: fromSetLogs(setLogs),
      workouts,
      photos: await getPersistence().listPhotos(),
    },
  ];
  if (partner && state.partner) {
    people.push({
      personId: partner.state.personId,
      state: partner.state,
      history: partner.history,
      setLogs: fromSetLogs(partner.setLogs),
      workouts: partner.workouts,
      photos: await getPartnerPersistence().listPhotos(),
    });
  }
  return { app: 'tanafit', format: BACKUP_FORMAT, exportedAt: now.toISOString(), people };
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

  const v4 = BackupSchema.safeParse(raw);
  const v3 = v4.success ? undefined : BackupV3Schema.safeParse(raw);
  if (!v4.success && !v3?.success) {
    const format = (raw as { app?: unknown; format?: unknown } | null)?.format;
    const fromTanaFit = (raw as { app?: unknown } | null)?.app === 'tanafit';
    const reason =
      !fromTanaFit || typeof format !== 'number'
        ? 'invalid'
        : format > BACKUP_FORMAT
          ? 'tooNew'
          : format < OLDEST_FORMAT
            ? 'oldVersion'
            : 'invalid';
    throw new BackupError(reason);
  }

  const migrate = (document: unknown): AppState => {
    try {
      return migrateState(document);
    } catch (error) {
      const newer = error instanceof StateFormatError && error.message.includes('newer version');
      const old = error instanceof StateFormatError && error.message.includes('previous version');
      throw new BackupError(newer ? 'tooNew' : old ? 'oldVersion' : 'invalid');
    }
  };
  const toData = (person: z.infer<typeof PersonBackupSchema>, state: AppState): FullData => ({
    state,
    history: person.history,
    setLogs: toSetLogs(person.setLogs),
    workouts: person.workouts,
    photos: person.photos,
  });

  if (v3?.success) {
    // A file of this layout never has a partner: whatever the document says is dropped.
    const { partner: _none, ...state } = migrate(v3.data.state);
    const data = toData(v3.data, state);
    return { data, exportedAt: v3.data.exportedAt, summary: summarize(data) };
  }
  if (!v4.success) throw new BackupError('invalid');

  const { people, exportedAt } = v4.data;
  const me = people.find((p) => p.personId === 'me');
  const second = people.find((p) => p.personId === 'p2');
  if (!me || people.length !== (second ? 2 : 1)) throw new BackupError('invalid');
  const ownerState = migrate(me.state);
  let partner: FullData | null = null;
  let state = ownerState;
  if (second && ownerState.partner) {
    const partnerState = migrate(second.state);
    if (partnerState.personId !== 'p2') throw new BackupError('invalid');
    partner = toData(second, partnerState);
  } else if (ownerState.partner) {
    // A registry entry without the partner's data would point at nothing.
    const { partner: _lost, ...rest } = ownerState;
    state = rest;
  }
  const data = toData(me, state);
  return { data, partner, exportedAt, summary: summarize(data) };
}

/** Replaces the stored data with a parsed backup and reloads the photos. */
export async function restoreBackup(backup: ParsedBackup): Promise<void> {
  let { data } = backup;
  if (backup.partner === undefined) {
    // A file made before couple mode: the partner of this device stays, so their entry in the owner's state too.
    const local = useAppStore.getState().state.partner;
    if (local) {
      const { schedule, planMode, customPlan } = data.state;
      const days = planMode === 'custom' ? customPlan.map((d) => d.weekday) : schedule.days;
      const partner = { ...local, pairDays: local.pairDays.filter((d) => days.includes(d)) };
      data = { ...data, state: { ...data.state, partner } };
    }
  }
  await restoreData(data, backup.partner);
  resetPhotos();
  await loadPhotos({ force: true });
}
