import { z } from 'zod';

import rawStretches from '../../data/stretches.json';
import { StretchSchema } from './schema';

export type Stretch = z.infer<typeof StretchSchema>;

/** The warm-up and cool-down exercises, in dataset order (the order breaks ties). */
export const STRETCHES: readonly Stretch[] = Object.freeze(
  z.array(StretchSchema).parse(rawStretches),
);

const byId: ReadonlyMap<string, Stretch> = new Map(STRETCHES.map((s) => [s.id, s]));

export function getStretch(id: string): Stretch | undefined {
  return byId.get(id);
}
