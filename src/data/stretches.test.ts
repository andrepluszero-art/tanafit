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

  it('the texts do not tell to switch sides or reverse (the voice does), and a move per side says "left"', () => {
    for (const s of STRETCHES) {
      const all = [...s.instructions.en, ...s.instructions.it].join(' ');
      expect(all).not.toMatch(/switch|reverse|other (side|way|leg)|cambia|inverti|altra parte/i);
      if (s.unilateral && s.id !== 'Seated_Floor_Hamstring_Stretch') {
        expect(s.instructions.en.join(' ')).toMatch(/left/);
        expect(s.instructions.it.join(' ')).toMatch(/sinistr/);
      }
    }
  });

  it('only circles reverse, and only a wall or a chair is ever needed', () => {
    for (const s of STRETCHES) {
      if (s.reverses) expect(s.id).toMatch(/Circles$/);
      for (const need of s.needs ?? []) expect(['wall', 'chair']).toContain(need);
    }
  });

  it('finds a stretch by id', () => {
    expect(getStretch('Childs_Pose')?.kind).toBe('stretch');
    expect(getStretch('Pushups')).toBeUndefined();
  });
});
