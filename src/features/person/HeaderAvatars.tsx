import { useTranslation } from 'react-i18next';

import { cx } from '@/lib/cx';
import { routeHref } from '@/lib/router';
import { useAppStore } from '@/store';

import styles from './HeaderAvatars.module.css';
import { type PersonLabel, usePeople } from './usePerson';

function Avatar({ person, href, small }: { person: PersonLabel; href: string; small?: boolean }) {
  const { t } = useTranslation();
  return (
    <a className={styles.touch} href={href} aria-label={t('profile.open', { name: person.name })}>
      <span
        className={cx(styles.avatar, styles[person.color], small && styles.small)}
        aria-hidden="true"
      >
        {person.initial}
      </span>
    </a>
  );
}

/**
 * The avatars in the header: yours always, the partner's too (smaller) while one is active. Each
 * opens the profile of that person. Without a partner there is nothing of couple mode to see.
 */
export function HeaderAvatars() {
  const people = usePeople();
  const active = useAppStore((store) => !!store.partner && !!store.state.partner?.active);
  return (
    <span className={styles.group}>
      <Avatar person={people.me} href={routeHref({ name: 'profilo' })} />
      {active && people.p2 && (
        <Avatar person={people.p2} href={routeHref({ name: 'partner' })} small />
      )}
    </span>
  );
}
