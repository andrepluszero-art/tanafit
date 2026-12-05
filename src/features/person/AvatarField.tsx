import { useTranslation } from 'react-i18next';

import { Muted, Row, Stack } from '@/components/Layout';
import { Segmented } from '@/components/Segmented';
import type { Sex } from '@/engine';
import { DEFAULT_BUILD, DEFAULT_SHAPE } from '@/features/exercises/bodyMap';
import { BodyPreview } from '@/features/exercises/BodyPreview';
import { BODY_BUILDS, BODY_SHAPES, type BodyBuildId, type BodyShapeId } from '@/store/schema';

type Props = {
  sex: Sex;
  /** Absent means the default figure of the sex. */
  shape: BodyShapeId | undefined;
  build: BodyBuildId | undefined;
  onChange: (changes: { shape?: BodyShapeId; build?: BodyBuildId }) => void;
};

/**
 * Choice of the look of the avatar (shape and build) with a preview that follows the choice. It
 * only changes the drawing: the plan never reads it.
 */
export function AvatarField({ sex, shape, build, onChange }: Props) {
  const { t } = useTranslation();
  const currentShape = shape ?? DEFAULT_SHAPE[sex];
  const currentBuild = build ?? DEFAULT_BUILD;
  return (
    <Row gap={4} align="start">
      <BodyPreview sex={sex} shape={shape} build={build} label={t('avatar.preview')} />
      <Stack gap={3} style={{ flex: '1 1 12rem', minWidth: 0 }}>
        <Segmented
          legend={t('avatar.shape')}
          showLegend
          value={currentShape}
          onChange={(next) => onChange({ shape: next })}
          options={BODY_SHAPES.map((value) => ({ value, label: t(`avatar.shapes.${value}`) }))}
        />
        <Muted small>{t(`avatar.shapeHints.${currentShape}`)}</Muted>
        <Segmented
          legend={t('avatar.build')}
          showLegend
          value={currentBuild}
          onChange={(next) => onChange({ build: next })}
          options={BODY_BUILDS.map((value) => ({ value, label: t(`avatar.builds.${value}`) }))}
        />
        <Muted small>{t(`avatar.buildHints.${currentBuild}`)}</Muted>
        <Muted small>{t('avatar.note')}</Muted>
      </Stack>
    </Row>
  );
}
