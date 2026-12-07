import { useTranslation } from 'react-i18next';

import { type Route, routeHref } from '@/lib/router';

import styles from './BackLink.module.css';

/** The way back at the top of a screen that is not a tab: `‹ Piano`. */
export function BackLink({ to = { name: 'plan' }, label }: { to?: Route; label?: string }) {
  const { t } = useTranslation();
  return (
    <a className={styles.back} href={routeHref(to)}>
      <span aria-hidden="true">‹</span> {label ?? t('nav.plan')}
    </a>
  );
}
