import { cx } from '@/lib/cx';

import styles from './Person.module.css';
import type { PersonLabel } from './usePerson';

/** `(A) Andrea`: initial in the person's colour, then the name. The colour never stands alone. */
export function PersonBadge({ person, className }: { person: PersonLabel; className?: string }) {
  return (
    <span className={cx(styles.badge, className)}>
      <span className={cx(styles.initial, styles[person.color])} aria-hidden="true">
        {person.initial}
      </span>
      <span className={styles.name}>{person.name}</span>
    </span>
  );
}

/** A band across the top of a screen that belongs to one person: colour, initial and name. */
export function PersonBand({ person, prefix }: { person: PersonLabel; prefix?: string }) {
  return (
    <p className={cx(styles.band, styles[`band-${person.color}`])}>
      <span className={styles.bandInitial} aria-hidden="true">
        {person.initial}
      </span>
      <span className={styles.bandText}>
        {prefix && <span className={styles.bandPrefix}>{prefix}</span>}
        <span className={styles.bandName}>{person.name}</span>
      </span>
    </p>
  );
}
