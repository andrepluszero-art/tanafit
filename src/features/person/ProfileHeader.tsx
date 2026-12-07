import { Muted } from '@/components/Layout';
import { cx } from '@/lib/cx';

import styles from './ProfileHeader.module.css';
import type { PersonLabel } from './usePerson';

/** The top of a profile: a big avatar (initial in the person's colour), the name and a line under it. */
export function ProfileHeader({ person, subtitle }: { person: PersonLabel; subtitle: string }) {
  return (
    <header className={styles.header}>
      <span className={cx(styles.avatar, styles[person.color])} aria-hidden="true">
        {person.initial}
      </span>
      <div className={styles.text}>
        <h1>{person.name}</h1>
        <Muted small>{subtitle}</Muted>
      </div>
    </header>
  );
}
