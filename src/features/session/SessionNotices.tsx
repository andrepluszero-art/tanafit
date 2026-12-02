import { useTranslation } from 'react-i18next';

import { Banner } from '@/components/Banner';
import type { LoadedSession } from '@/engine';
import { useExerciseText } from '@/features/exercise/useExerciseText';
import { useFormat } from '@/i18n/useFormat';
import { CATALOG } from '@/store';

/** Says which exercises were replaced or removed because even the lightest weight is too heavy. */
export function SessionNotices({
  session,
  className,
}: {
  session: Pick<LoadedSession, 'notices'>;
  className?: string;
}) {
  const { t } = useTranslation();
  const text = useExerciseText();
  const format = useFormat();
  if (!session.notices?.length) return null;
  return (
    <>
      {session.notices.map((notice) => {
        const exercise = CATALOG.byId.get(notice.exerciseId);
        const other = notice.replacedBy ? CATALOG.byId.get(notice.replacedBy) : undefined;
        if (!exercise) return null;
        const params = {
          name: text.name(exercise),
          other: other ? text.name(other) : '',
          kg: format.number(notice.weight ?? 0),
        };
        return (
          <Banner
            key={`${notice.kind}:${notice.exerciseId}`}
            role="status"
            tone="info"
            className={className}
          >
            {t(`session.notice.${notice.kind}`, params)}
          </Banner>
        );
      })}
    </>
  );
}
