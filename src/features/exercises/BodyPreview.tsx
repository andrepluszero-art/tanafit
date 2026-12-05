import type { Sex } from '@/engine';
import type { BodyBuildId, BodyShapeId } from '@/store/schema';

import { BODY_VIEWBOX, bodyFor, type BodyShape } from './bodyMap';
import styles from './BodyPreview.module.css';

const MIRROR = 'translate(200 0) scale(-1 1)';

function Shape({ shape, className }: { shape: BodyShape; className?: string }) {
  return (
    <>
      <path className={className} d={shape.d} />
      {shape.mirrored && <path className={className} d={shape.d} transform={MIRROR} />}
    </>
  );
}

type Props = {
  sex: Sex | undefined;
  shape: BodyShapeId | undefined;
  build: BodyBuildId | undefined;
  label: string;
};

/** The front of an avatar without muscle zones to press: the preview next to the choice of look. */
export function BodyPreview({ sex, shape, build, label }: Props) {
  const body = bodyFor(sex, shape, build);
  return (
    <svg
      className={styles.preview}
      viewBox={BODY_VIEWBOX}
      role="img"
      aria-label={label}
      data-preview={`${sex ?? 'male'}/${shape ?? 'default'}/${build ?? 'default'}`}
    >
      {body.hair && <path className={styles.hair} d={body.hair.d} />}
      <ellipse className={styles.body} {...body.head} />
      {body.silhouette.map((part) => (
        <Shape key={part.d} shape={part} className={styles.body} />
      ))}
      {body.zones.front.map((zone) => (
        <Shape key={zone.d} shape={zone} className={styles.zone} />
      ))}
      {body.lines.front.map((line) => (
        <Shape key={line.d} shape={line} className={styles.line} />
      ))}
    </svg>
  );
}
