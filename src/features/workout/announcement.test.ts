import { describe, expect, it } from 'vitest';

import { STRETCHES } from '@/data/stretches';
import en from '@/i18n/locales/en.json';
import it_ from '@/i18n/locales/it.json';

import {
  announcementFor,
  announceSeconds,
  firstSentence,
  MAX_ANNOUNCE_CHARS,
  MAX_ANNOUNCE_SECONDS,
} from './announcement';
import { cueFor } from './cueFor';

const named = (template: string, name: string) =>
  template.replace('{{name}}', name).replace('{{text}}', '').trim();

describe('announcement', () => {
  it('keeps the first sentence of a text', () => {
    expect(firstSentence('Tieni la schiena dritta. Poi respira.')).toBe('Tieni la schiena dritta.');
    expect(firstSentence('Senza punto')).toBe('Senza punto');
  });

  it('drops the explanation when the whole does not fit the wait', () => {
    const long = `${'a'.repeat(MAX_ANNOUNCE_CHARS)}.`;
    expect(announcementFor('Done.', 'Next: X.', long)).toBe('Done. Next: X.');
    expect(announcementFor('', 'Next: X.', 'Short one. Second.')).toBe('Next: X. Short one.');
  });

  it('waits at least 5 s and at most 7 s, and 5 s with the voice off', () => {
    expect(announceSeconds('x'.repeat(200), false)).toBe(5);
    expect(announceSeconds('x'.repeat(10), true)).toBe(5);
    expect(announceSeconds('x'.repeat(500), true)).toBe(MAX_ANNOUNCE_SECONDS);
  });

  it.each([
    ['it', it_.workout.guided],
    ['en', en.workout.guided],
  ] as const)('fits every stretch in %s within the longest wait', (lang, guided) => {
    for (const stretch of STRETCHES) {
      const cue = cueFor(stretch.id, lang);
      const spoken = cue ?? stretch.instructions[lang][0] ?? '';
      const text = announcementFor(
        guided.speakFinished,
        named(guided.speakNext, stretch.name[lang]),
        spoken,
      );
      expect(text.length, `${stretch.id}: ${text}`).toBeLessThanOrEqual(MAX_ANNOUNCE_CHARS);
    }
  });
});
