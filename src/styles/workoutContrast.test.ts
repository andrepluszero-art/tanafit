import { describe, expect, it } from 'vitest';

import workoutCss from '@/features/workout/Workout.module.css?raw';

import baseCss from './base.css?raw';
import tokensCss from './tokens.css?raw';

/** The value of a token for one theme: `light-dark(a, b)` or a single color. */
function color(name: string, theme: 'light' | 'dark'): string {
  const value = new RegExp(String.raw`^\s*${name}\s*:\s*([^;]+);`, 'm')
    .exec(tokensCss)?.[1]
    ?.trim();
  if (!value) throw new Error(`no token ${name}`);
  const pair = /^light-dark\(\s*(#[0-9a-f]{6})\s*,\s*(#[0-9a-f]{6})\s*\)$/i.exec(value);
  if (pair) return (theme === 'light' ? pair[1] : pair[2])!;
  if (/^#[0-9a-f]{6}$/i.test(value)) return value;
  throw new Error(`cannot read ${name}: ${value}`);
}

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const channel = parseInt(hex.slice(i, i + 2), 16) / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** WCAG 2.x contrast ratio. */
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

// The pairs the workout screens use, with the tokens they come from. WCAG AA for text is 4.5:1
// (large text only needs 3:1, but all of it is held to the stricter rule here).
const PAIRS: readonly [string, string, string][] = [
  ['--ink', '--bg', 'exercise name, numbers, dose'],
  ['--ink-muted', '--bg', 'secondary text, unit, progress bar'],
  ['--ink', '--surface', 'default buttons'],
  ['--on-accent', '--accent', 'main button'],
  ['--accent-ink', '--accent-soft', 'notice'],
];

describe('workout contrast (WCAG AA)', () => {
  for (const theme of ['light', 'dark'] as const) {
    for (const [fg, bg, use] of PAIRS) {
      it(`${theme}: ${fg} on ${bg} (${use}) is at least 4.5:1`, () => {
        expect(contrast(color(fg, theme), color(bg, theme))).toBeGreaterThanOrEqual(4.5);
      });
    }
  }
});

describe('workout motion', () => {
  it('has a reduced-motion rule for the whole app', () => {
    expect(baseCss).toMatch(/@media \(prefers-reduced-motion: reduce\)[\s\S]*animation-duration/);
  });

  it('has no animation or transition of its own', () => {
    expect(workoutCss).not.toMatch(/\b(animation|transition)\b/);
  });
});

/** The first declaration of `property` in the rule of `selector`, in rem (1 rem = 16 px). */
function rem(selector: string, property: string): number {
  const start = workoutCss.indexOf(`\n${selector} {`);
  const body = start === -1 ? '' : workoutCss.slice(start, workoutCss.indexOf('}', start));
  const value = new RegExp(String.raw`${property}:\s*([\d.]+)rem`).exec(body)?.[1];
  if (!value) throw new Error(`no ${property} for ${selector}`);
  return parseFloat(value);
}
const px = (r: number) => r * 16;

describe('workout sizes (stima, spec §9.3)', () => {
  it('exercise name 40-56 px', () => {
    expect(px(rem('.name', 'font-size'))).toBeGreaterThanOrEqual(40);
    expect(px(rem('.name', 'font-size'))).toBeLessThanOrEqual(56);
  });

  it('numbers 72-120 px', () => {
    expect(px(rem('.value', 'font-size'))).toBeGreaterThanOrEqual(72);
    expect(px(rem('.value', 'font-size'))).toBeLessThanOrEqual(120);
  });

  it('secondary text at least 18 px, buttons included', () => {
    for (const selector of [
      '.secondary',
      '.unit',
      '.notice',
      '.bar',
      '.nav button',
      '.actions button',
      '.adjust button',
      '.bar button',
    ])
      expect(px(rem(selector, 'font-size')), selector).toBeGreaterThanOrEqual(18);
  });

  it('main button at least 72 px tall, counter buttons at least 56 px', () => {
    expect(px(rem('.main', 'min-height'))).toBeGreaterThanOrEqual(72);
    expect(px(rem('.counter button', 'min-height'))).toBeGreaterThanOrEqual(56);
  });
});
