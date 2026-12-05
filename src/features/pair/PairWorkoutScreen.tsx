import { useTranslation } from 'react-i18next';

import { ButtonLink } from '@/components/Button';
import { Muted, Page } from '@/components/Layout';
import { ScreenTitle } from '@/components/ScreenTitle';
import { routeHref } from '@/lib/router';

/** The workout done together (route `#/coppia/<sessionId>`). The turns come in the next step. */
export function PairWorkoutScreen({ sessionId }: { sessionId: string }) {
  const { t } = useTranslation();
  return (
    <Page data-session={sessionId}>
      <ScreenTitle title={t('pair.workout.title')} />
      <Muted>{t('common.comingSoon')}</Muted>
      <ButtonLink href={routeHref({ name: 'plan' })}>{t('session.back')}</ButtonLink>
    </Page>
  );
}
