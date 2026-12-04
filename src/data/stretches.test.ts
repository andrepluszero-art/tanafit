import { describe, expect, it } from 'vitest';

import { getExercise } from './exercises';
import { getStretch, STRETCHES } from './stretches';
import cues from './voiceCues.json';

describe('stretches', () => {
  it('has mobility moves for the warm-up and stretches for the cool-down', () => {
    expect(STRETCHES.filter((s) => s.kind === 'mobility').length).toBeGreaterThan(5);
    expect(STRETCHES.filter((s) => s.kind === 'stretch').length).toBeGreaterThan(5);
  });

  it('every stretch has Italian text and a spoken explanation, and no id clashes with an exercise', () => {
    for (const s of STRETCHES) {
      expect(s.name.it).not.toBe('');
      expect(s.instructions.it.length).toBe(s.instructions.en.length);
      expect(s.id in cues).toBe(true);
      expect(getExercise(s.id)).toBeUndefined();
    }
  });

  it('finds a stretch by id', () => {
    expect(getStretch('Childs_Pose')?.kind).toBe('stretch');
    expect(getStretch('Pushups')).toBeUndefined();
  });
});
