import { type ReactNode, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Banner } from '@/components/Banner';
import { Button, IconLink } from '@/components/Button';
import { Icon } from '@/components/Icon';
import { Logo } from '@/components/Logo';
import { useFrameTicker } from '@/features/exercise/useFrameTicker';
import { HeaderAvatars } from '@/features/person/HeaderAvatars';
import { useFormat } from '@/i18n/useFormat';
import { cx } from '@/lib/cx';
import { type Route, routeHref, tabOf, useRoute } from '@/lib/router';
import { useToday } from '@/lib/useToday';
import { useAppStore } from '@/store';

import styles from './AppShell.module.css';
import { TabBar } from './TabBar';
import { UpdatePrompt } from './UpdatePrompt';

/** Scrolls to the top when the user moves to another screen. */
function useScrollReset(route: Route): void {
  const key =
    route.name === 'session' || route.name === 'allenamento'
      ? `${route.name}/${route.sessionId}`
      : route.name;
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [key]);
}

/** Page chrome: skip link, storage notices, the current screen and the tab bar. */
export function AppShell({ children }: { children: (route: Route) => ReactNode }) {
  const { t } = useTranslation();
  const route = useRoute();
  const storage = useAppStore((store) => store.storage);
  const saveFailed = useAppStore((store) => store.saveFailed);
  const v1Reset = useAppStore((store) => store.v1Reset);
  const today = useToday();
  const format = useFormat();
  // During a workout and the first launch the chrome steps back: no header, no tab bar.
  const immersive =
    route.name === 'session' ||
    route.name === 'allenamento' ||
    route.name === 'coppia' ||
    route.name === 'benvenuto' ||
    route.name === 'stretching';
  useScrollReset(route);
  useFrameTicker();
  // Settings act like an overlay: the header button closes them back to where the user was.
  const inSettings = route.name === 'settings' || route.name === 'schede';
  const [backHref, setBackHref] = useState(routeHref({ name: 'plan' }));
  const currentHref = routeHref(route);
  // The first launch is not a place to come back to: the partner's one is left for their profile
  // and closing the settings must not reopen its questions.
  if (!inSettings && route.name !== 'benvenuto' && backHref !== currentHref)
    setBackHref(currentHref);

  return (
    <>
      <a
        className={styles.skip}
        href="#main"
        onClick={(e) => {
          // Keep the hash for routing: move focus instead of navigating.
          e.preventDefault();
          document.getElementById('main')?.focus();
        }}
      >
        {t('shell.skip')}
      </a>
      <div className={cx(styles.frame, immersive && styles.immersive)}>
        {!immersive && (
          <header className={styles.header}>
            <a className={styles.brand} href={routeHref({ name: 'plan' })}>
              <Logo />
              <span className={styles.wordmark}>{t('app.name').toLowerCase()}</span>
            </a>
            <div className={styles.meta}>
              <time dateTime={today}>{format.date(today)}</time>
              <HeaderAvatars />
              <IconLink
                href={inSettings ? backHref : routeHref({ name: 'settings' })}
                label={t(inSettings ? 'nav.closeSettings' : 'nav.openSettings')}
              >
                <Icon name={inSettings ? 'close' : 'settings'} />
              </IconLink>
            </div>
          </header>
        )}
        <UpdatePrompt />
        {storage === 'memory' && <Banner role="alert">{t('shell.notSaved')}</Banner>}
        {v1Reset && (
          <Banner
            role="status"
            tone="info"
            actions={
              <Button size="sm" onClick={() => useAppStore.setState({ v1Reset: false })}>
                {t('common.close')}
              </Button>
            }
          >
            {t('shell.v1Reset')}
          </Banner>
        )}
        {saveFailed && (
          <Banner role="alert" tone="danger">
            {t('shell.saveFailed')}
          </Banner>
        )}
        <main id="main" className={styles.main} tabIndex={-1}>
          {children(route)}
        </main>
      </div>
      {!immersive && <TabBar current={tabOf(route)} />}
    </>
  );
}
