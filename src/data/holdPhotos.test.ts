import { describe, expect, it } from 'vitest';

import { EXERCISES, getExercise } from './exercises';
import { hasPhoto, HOLD_PHOTOS, holdFrame, holdPhotoMode } from './holdPhotos';
import { getStretch, STRETCHES } from './stretches';

describe('hold photos', () => {
  it('every id exists as an exercise or a stretch, and is a timed hold or a static stretch', () => {
    for (const id of Object.keys(HOLD_PHOTOS)) {
      const exercise = getExercise(id);
      const stretch = getStretch(id);
      expect(exercise ?? stretch, id).toBeDefined();
      if (exercise) expect(exercise.type).toBe('timed');
      if (stretch) expect(stretch.kind).toBe('stretch');
    }
  });

  it('every timed exercise and every static stretch has an entry; mobility moves have none', () => {
    for (const e of EXERCISES.filter((x) => x.type === 'timed')) {
      // An exercise without a photo has nothing to choose.
      if (hasPhoto(e.id)) expect(holdPhotoMode(e.id), e.id).toBeDefined();
      else expect(holdPhotoMode(e.id), e.id).toBeUndefined();
    }
    for (const s of STRETCHES) {
      if (s.kind === 'stretch') expect(holdPhotoMode(s.id), s.id).toBeDefined();
      else expect(holdPhotoMode(s.id), s.id).toBeUndefined();
    }
  });

  it('picks the frame that shows the held position', () => {
    expect(holdFrame('single')).toBe(0);
    expect(holdFrame('singleEnd')).toBe(1);
  });
});
