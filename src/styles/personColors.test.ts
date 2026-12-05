import { describe, expect, it } from 'vitest';

import tokensCss from './tokens.css?raw';

function token(name: string): { light: string; dark: string } {
  const line = tokensCss.split('\n').find((l) => l.trim().startsWith(`${name}:`)) ?? '';
  const match = /light-dark\((#[0-9a-f]{6}),\s*(#[0-9a-f]{6})\)/i.exec(line);
  if (!match) throw new Error(`no light-dark token ${name}`);
  return { light: match[1]!, dark: match[2]! };
}

function luminance(hex: string): number {
  const channel = (i: number) => {
    const c = Number.parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(0) + 0.7152 * channel(1) + 0.0722 * channel(2);
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

describe('person colours', () => {
  for (const who of ['me', 'partner'] as const) {
    for (const theme of ['light', 'dark'] as const) {
      it(`${who} (${theme}): AA text on the colour, visible against the surface`, () => {
        const fill = token(`--person-${who}`)[theme];
        const on = token(`--on-person-${who}`)[theme];
        const surface = token('--surface')[theme];
        expect(contrast(fill, on)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(fill, surface)).toBeGreaterThanOrEqual(3);
      });
    }
  }
});
