import { describe, expect, it } from 'vitest';

import { i18n, setLocale } from '..';
import { detectLocale, matchLocale, saveLocale, toLocale } from '../locale';

describe('locale detection', () => {
  it('matches language tags regardless of region and case', () => {
    expect(matchLocale('it')).toBe('it');
    expect(matchLocale('it-IT')).toBe('it');
    expect(matchLocale('EN_us')).toBe('en');
    expect(matchLocale('de-DE')).toBeUndefined();
    expect(matchLocale(null)).toBeUndefined();
    expect(toLocale('de-DE')).toBe('it');
  });

  it('uses the first supported browser language', () => {
    expect(detectLocale(['de-DE', 'it-IT', 'en-US'])).toBe('it');
    expect(detectLocale(['en-GB', 'it'])).toBe('en');
  });

  it('falls back to Italian when no browser language is supported', () => {
    expect(detectLocale(['de-DE', 'fr'])).toBe('it');
    expect(detectLocale([])).toBe('it');
  });

  it('prefers the saved choice over the browser language', () => {
    saveLocale('en');
    expect(detectLocale(['it-IT'])).toBe('en');
  });

  it('ignores a saved value that is not a supported locale', () => {
    localStorage.setItem('tanafit.locale', 'xx');
    expect(detectLocale(['it'])).toBe('it');
  });
});

describe('setLocale', () => {
  it('changes the language, the document language and the saved choice', async () => {
    await setLocale('it');
    expect(i18n.language).toBe('it');
    expect(document.documentElement.lang).toBe('it');
    expect(detectLocale(['en'])).toBe('it');
    expect(i18n.t('nav.plan')).toBe('Piano');
  });

  it('applies Italian plural rules', async () => {
    await setLocale('it');
    expect([1, 2].map((count) => i18n.t('units.reps', { count }))).toEqual([
      '1 ripetizione',
      '2 ripetizioni',
    ]);
  });

  it('applies English plural rules', () => {
    expect([1, 2].map((count) => i18n.t('units.reps', { count }))).toEqual(['1 rep', '2 reps']);
  });
});
