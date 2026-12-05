import type { WorkoutLog } from '@/store';

import variants from './variants.it.json';

export type MessageKind =
  | 'announce'
  | 'start'
  | 'finish'
  | 'pair'
  | 'weeklyHigh'
  | 'weeklyMid'
  | 'weeklyLow'
  | 'weeklyZero';

export type MessageContext = {
  name: string;
  /** The partner of a pair workout (the message of kind "pair"). */
  partner?: string;
  what?: string;
  day?: string;
  time?: string;
  minutes?: number;
  kcal?: number | null;
  rpe?: number | null;
  count?: number;
  km?: number;
};

/** The Italian variants: 25 per kind, 10 for the pair workout. */
export const VARIANTS: Record<MessageKind, readonly string[]> = variants;

/** How many of the latest variants are not repeated. */
const RECENT = 5;

export function weeklyKind(count: number): MessageKind {
  if (count <= 0) return 'weeklyZero';
  if (count <= 2) return 'weeklyLow';
  return count <= 4 ? 'weeklyMid' : 'weeklyHigh';
}

/** A random variant index that is not among the last five used. */
export function pickVariant(kind: MessageKind, recent: number[], random: () => number): number {
  const skip = new Set(recent.slice(-RECENT));
  const free = VARIANTS[kind].map((_, i) => i).filter((i) => !skip.has(i));
  return free[Math.min(free.length - 1, Math.floor(random() * free.length))] ?? 0;
}

const num = (n: number | null | undefined) =>
  n === null || n === undefined || Number.isNaN(n) ? undefined : String(n).replace('.', ',');

/** Replaces the placeholders; an optional `[[...]]` part with a missing value is dropped whole. */
export function renderMessage(template: string, ctx: MessageContext): string {
  const values: Record<string, string | undefined> = {
    nome: ctx.name === '' ? undefined : ctx.name,
    partner: ctx.partner === '' ? undefined : ctx.partner,
    cosa: ctx.what === '' ? undefined : ctx.what,
    giorno: ctx.day,
    ora: ctx.time,
    minuti: num(ctx.minutes),
    kcal: num(ctx.kcal),
    fatica: num(ctx.rpe),
    conteggio: num(ctx.count),
    km: num(ctx.km),
  };
  const fill = (part: string, onMissing: string) =>
    part.replace(/\{(\w+)\}/g, (_, key: string) => values[key] ?? onMissing);
  const missing = (part: string) => [...part.matchAll(/\{(\w+)\}/g)].some(([, k]) => !values[k!]);
  return template
    .replace(/\[\[(.*?)\]\]/g, (_, part: string) => (missing(part) ? '' : fill(part, '')))
    .replace(/\{(\w+)\}/g, (_, key: string) => values[key] ?? '')
    .replace(/ +([.,!?;:])/g, '$1')
    .replace(/ {2,}/g, ' ')
    .trim();
}

/** What a finished workout tells the group. */
export function workoutContext(w: WorkoutLog): Omit<MessageContext, 'name'> {
  return {
    ...(w.label && { what: w.label }),
    minutes: w.minutes,
    kcal: w.kcal,
    rpe: w.rpe,
    ...(w.km !== undefined && { km: w.km }),
  };
}
