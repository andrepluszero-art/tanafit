import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Banner } from '@/components/Banner';
import { Button, ButtonLink } from '@/components/Button';
import { routeHref } from '@/lib/router';
import { readPref, writePref } from '@/lib/storage';
import { useToday } from '@/lib/useToday';
import { useAppStore } from '@/store';

import { retestDue } from './retestDue';

const PREF = 'retestDismissed';

/** A banner that offers to redo the test; "Not now" hides it until the next test. */
export function RetestReminder() {
  const { t } = useTranslation();
  const today = useToday();
  const test = useAppStore((store) => store.state.fitnessTest);
  const schedule = useAppStore((store) => store.state.schedule);
  const [dismissed, setDismissed] = useState(() => readPref(PREF) === test?.date);

  if (dismissed || !retestDue(test, schedule, today)) return null;
  return (
    <Banner
      tone="info"
      role="status"
      actions={
        <>
          <ButtonLink size="sm" href={routeHref({ name: 'benvenuto', step: 'test' })}>
            {t('onboarding.retest.cta')}
          </ButtonLink>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              if (test) writePref(PREF, test.date);
              setDismissed(true);
            }}
          >
            {t('onboarding.retest.dismiss')}
          </Button>
        </>
      }
    >
      <strong>{t('onboarding.retest.title')}</strong> {t('onboarding.retest.body')}
    </Banner>
  );
}
