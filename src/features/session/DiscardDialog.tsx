import { useTranslation } from 'react-i18next';

import { Button } from '@/components/Button';
import { Dialog } from '@/components/Dialog';
import { Muted, Stack } from '@/components/Layout';

/** Asks before a started workout is thrown away (sets already logged are deleted). */
export function DiscardDialog({
  cardio,
  onConfirm,
  onClose,
}: {
  cardio?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Dialog title={t('workout.run.discardTitle')} onClose={onClose}>
      <Stack>
        <Muted>{t(cardio ? 'workout.run.discardBodyCardio' : 'workout.run.discardBody')}</Muted>
        <Button variant="danger" block onClick={onConfirm}>
          {t('workout.run.discardConfirm')}
        </Button>
        <Button block onClick={onClose}>
          {t('common.cancel')}
        </Button>
      </Stack>
    </Dialog>
  );
}
