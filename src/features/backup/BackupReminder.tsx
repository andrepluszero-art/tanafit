import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Banner } from '@/components/Banner';
import { Button } from '@/components/Button';
import { useToday } from '@/lib/useToday';
import { useAppStore } from '@/store';

import { isBackupDue, shareBackup } from './backup';

/** Asks for a backup when the last one is over a week old. */
export function BackupReminder() {
  const { t } = useTranslation();
  const today = useToday();
  const lastBackupAt = useAppStore((store) => store.state.lastBackupAt);
  const [failed, setFailed] = useState(false);
  // Read once: the reminder should not vanish under the user's finger on a clock tick.
  const [now] = useState(() => Date.now());
  if (!isBackupDue(lastBackupAt, now)) return null;

  const save = () => {
    setFailed(false);
    shareBackup(today).catch(() => setFailed(true));
  };

  return (
    <Banner
      role={failed ? 'alert' : 'status'}
      tone={failed ? 'danger' : 'info'}
      actions={
        <Button size="sm" onClick={save}>
          {t('backup.reminder.cta')}
        </Button>
      }
    >
      {failed ? t('backup.exportFailed') : t('backup.reminder.body')}
    </Banner>
  );
}
