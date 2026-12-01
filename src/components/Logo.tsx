import styles from './Logo.module.css';

/** The TanaFit mark: a den arch around a dumbbell on an ember square. */
export function Logo() {
  return (
    <svg className={styles.logo} viewBox="0 0 30 30" aria-hidden="true" focusable="false">
      <rect className={styles.plate} width="30" height="30" rx="9" />
      <path className={styles.line} d="M7 24.5 V15 A8 8 0 0 1 23 15 V24.5" />
      <path className={styles.line} d="M10.5 19.5 H19.5 M10.5 16.5 V22.5 M19.5 16.5 V22.5" />
    </svg>
  );
}
