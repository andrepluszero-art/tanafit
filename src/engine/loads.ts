import { chainKey, zoneOf, zoneOfPattern } from '@/data';
import { type Exercise, PATTERN_IDS } from '@/data/schema';

import { baselineCapacity } from './baseline';
import {
  DELOAD_LOAD,
  FOCUS_GROUPS,
  isTeen,
  PROGRESSION,
  RATING_RIR,
  TIMED_MIN_SECONDS,
} from './constants';
import { availableWeights, hasEquipment } from './equipment';
import { capacityFromTest, levelsAt } from './fitnessTest';
import { balancePull, candidates, isFavored, maxSets, repRange, restSeconds } from './plan';
import { changesForNext, HARD_CUT, shouldDropSet } from './setFeedback';
import type {
  AutoTemplateId,
  Capacity,
  Catalog,
  EasierSwap,
  EndFeedback,
  EngineInput,
  LoadedItem,
  LoadedPlan,
  LoadedSession,
  NoteKey,
  OverrideKey,
  Plan,
  PlanItem,
  Prescription,
  RepRange,
  SessionNotice,
  TemplateId,
  TemplatePlan,
  WarmupSet,
} from './types';

/** stima (spec v2 §7.1): the longest hold prescribed, the same cap as the set counter (60 s). */
export const MAX_HOLD_SECONDS = 60;

/**
 * Estimated one-rep max from a set, using the Epley formula extended with
 * reps in reserve: a set of `reps` with `rir` left in the tank counts as a set
 * of `reps + rir` to failure.
 */
export function e1rm(weight: number, reps: number, rir: number): number {
  return weight * (1 + (reps + rir) / 30);
}

/** Reps possible with `weight` at `rir` reps in reserve, for a given one-rep max. */
export function repsAt(oneRepMax: number, weight: number, rir: number): number {
  return Math.round(30 * (oneRepMax / weight - 1) - rir);
}

/** The heaviest available weight that does not exceed `target` (else the lightest). */
export function nearestBelow(target: number, weights: readonly number[]): number {
  let result = weights[0] ?? 0;
  for (const weight of weights) if (weight <= target + 1e-6) result = weight;
  return result;
}

export type LoadChoice = { weight: number; reps: number; note?: NoteKey };

/**
 * Chooses the weight to use from the ones that are available.
 *
 * Every weight is scored by the reps it allows at the prescribed reps in
 * reserve: inside the rep range the score is the distance to the target, above
 * it there is a penalty. A weight that allows fewer than `range.min` reps is
 * never chosen. The lowest score wins; ties go to the heavier weight. The reps
 * are never above `range.max` (spec v2 §6.4): a weight that is too light is
 * held at the maximum. When even the lightest weight allows fewer than
 * `range.min`, the caller is told to use an easier variant.
 */
export function pickLoad(
  oneRepMax: number,
  range: RepRange,
  rir: number,
  weights: readonly number[],
): LoadChoice {
  let best: { weight: number; reps: number; score: number } | undefined;

  for (const weight of weights) {
    const reps = repsAt(oneRepMax, weight, rir);
    if (reps < Math.max(1, range.min)) continue;
    const score = reps <= range.max ? Math.abs(reps - range.target) : 10 + reps - range.max;
    if (!best || score < best.score || (score === best.score && weight > best.weight)) {
      best = { weight, reps, score };
    }
  }

  const lightest = weights[0] ?? 0;
  if (!best) {
    const reps = lightest > 0 ? Math.max(1, repsAt(oneRepMax, lightest, rir)) : 1;
    return { weight: lightest, reps, note: 'useEasierVariant' };
  }

  const choice: LoadChoice = { weight: best.weight, reps: Math.min(best.reps, range.max) };
  if (best.reps > range.max) choice.note = 'notEnoughWeight';
  return choice;
}

/** What a session of an exercise asked for and what was done (last set; seconds if timed). */
export type SetResult = { planned: number; done: number };

/**
 * "2 per 2" (NSCA): the load goes up only when the last set beat the plan by
 * at least 2 reps in each of the last `sessionsNeeded` sessions (3 for 14-17).
 */
export function progressDecision(
  results: readonly SetResult[],
  sessionsNeeded: 2 | 3,
): 'up' | 'hold' {
  const last = results.slice(-sessionsNeeded);
  return last.length === sessionsNeeded && last.every((r) => r.done >= r.planned + PROGRESSION.beat)
    ? 'up'
    : 'hold';
}

/** Share of the maximum hold prescribed at a given number of reps in reserve. */
function holdShare(rir: number, floor: number, deload: boolean): number {
  return Math.max(floor, 1 - rir * 0.08) * (deload ? 0.85 : 1);
}

export function overrideKey(exerciseId: string, sessionId: string): OverrideKey {
  return `${exerciseId}|${sessionId}`;
}

/** The progression chains of the exercises in `ids`. */
function chainsOf(ids: ReadonlySet<string>, catalog: Catalog): Set<string> {
  const chains = new Set<string>();
  for (const id of ids) {
    const exercise = catalog.byId.get(id);
    if (exercise) chains.add(chainKey(exercise, catalog.byId));
  }
  return chains;
}

/** The movement patterns of the exercises in `ids`, leaving out those of the `except` exercises. */
function patternsOf(
  ids: ReadonlySet<string>,
  except: readonly Exercise[],
  catalog: Catalog,
): Set<Exercise['patterns'][number]> {
  const patterns = new Set<Exercise['patterns'][number]>();
  for (const id of ids)
    if (!except.some((e) => e.id === id))
      for (const p of catalog.byId.get(id)?.patterns ?? []) patterns.add(p);
  return patterns;
}

/**
 * An easier exercise to use instead of `exercise` when even the lightest
 * weight is too heavy: its `progression.easier`, else a bodyweight exercise of
 * the same pattern. Owned equipment, exclusions and partner rules apply.
 */
function easierVariant(
  exercise: Exercise,
  pattern: PlanItem['pattern'],
  taken: ReadonlySet<string>,
  input: EngineInput,
  catalog: Catalog,
): Exercise | undefined {
  // One exercise per movement pattern in a session: not one that repeats a pattern of another exercise.
  const busy = patternsOf(taken, [exercise], catalog);
  const doable = (e: Exercise | undefined): e is Exercise =>
    !!e &&
    !taken.has(e.id) &&
    !e.patterns.some((p) => busy.has(p)) &&
    !input.excluded[e.id] &&
    e.partner !== 'required' &&
    hasEquipment(e, input.equipment);
  const easier = catalog.byId.get(exercise.progression?.easier ?? '');
  if (doable(easier)) return easier;
  // Across the pattern: never a variant of a chain already in the session (its own chain is covered above).
  const chains = chainsOf(taken, catalog);
  const pool = catalog.list.filter(
    (e) => e.type !== 'weighted' && doable(e) && !chains.has(chainKey(e, catalog.byId)),
  );
  return candidates(pattern, input.equipment, pool, new Set(), { level: 1 })[0];
}

/** The next easier variant of a bodyweight exercise's chain, when it is doable and free. */
function chainEasier(
  exercise: Exercise,
  taken: ReadonlySet<string>,
  input: EngineInput,
  catalog: Catalog,
): Exercise | undefined {
  const easier = catalog.byId.get(exercise.progression?.easier ?? '');
  return easier &&
    !taken.has(easier.id) &&
    !input.excluded[easier.id] &&
    easier.partner !== 'required' &&
    hasEquipment(easier, input.equipment)
    ? easier
    : undefined;
}

/**
 * Calculates the prescription of every exercise in every session.
 *
 * Sessions are walked in order while a capacity estimate is carried forward
 * for each exercise. The estimate starts from the baseline (or from the value
 * carried over from the previous block) and never grows on its own (spec v2
 * §6.5). When the user edits a session or rates an exercise the estimate is
 * re-anchored to what actually happened: always downward, upward only after
 * the "2 per 2" rule (3 per 3 for 14-17) and by a capped step. An exercise
 * that is still on its baseline starts at the lightest weight and the range
 * minimum (spec v2 §6.4).
 */
export function computeLoads(plan: Plan, input: EngineInput, catalog: Catalog): LoadedPlan {
  const capacity: Record<string, Capacity> = {};
  const results: Record<string, SetResult[]> = {};
  // Exercises that first appeared after a level-up: they start low, like a first appearance.
  const fresh = new Set<string>();
  // Easier-variant swaps whose original exercise is already back (it restarts at range.min, once).
  const restored = new Set<EasierSwap>();
  const teen = isTeen(input.profile.age);
  const sessionsNeeded = teen ? PROGRESSION.sessionsMinor : PROGRESSION.sessions;
  // Feedback waiting for the next session actually done (a skipped one does not use it up).
  let pending: { feedback: EndFeedback | null; underTarget: boolean } | null = null;
  // Planned vs done of every exercise of the sessions done so far (spec v2 §7.2).
  const recent: SetResult[][] = [];

  const sessions = plan.sessions.map((session): LoadedSession => {
    const rir = session.rir;
    const finished = !!input.done?.[session.id];
    const skippedOnly = !finished && !!input.skipped?.[session.id];
    // A past session that was neither done nor skipped was missed: it neither shows nor uses up the feedback.
    const missed = !finished && !skippedOnly && !!input.today && session.date < input.today;
    const passed = skippedOnly || missed;
    const effect = passed ? null : pending;
    if (!passed) pending = null;
    const ownFeedback = finished ? (input.endFeedback?.[session.id] ?? null) : null;
    // No load increase in a session that follows "hard" or that was rated "hard" or "easy".
    const noRise = effect?.feedback === 'hard' || ownFeedback === 'hard' || ownFeedback === 'easy';
    const sessionResults = new Map<string, SetResult>();
    let warmupPending = true;
    const taken = new Set(session.items.map((item) => item.exerciseId));
    // Planned exercises not loaded yet: only these can be pushed out by a measured chain.
    const unprocessed = new Set(taken);

    const build = (exercise: Exercise, item: PlanItem): Prescription => {
      const id = exercise.id;
      const first = !(id in capacity);
      if (first && input.profile.levelHistory?.some((e) => e.from <= session.id)) fresh.add(id);
      const carried = input.carried[id];
      capacity[id] ??= carried
        ? { value: carried, week: 0, source: 'carry' }
        : { value: baselineCapacity(exercise, input), week: 0, source: 'auto' };
      const anchor = capacity[id];
      const current = anchor.value;

      const override = input.overrides[overrideKey(id, session.id)];
      const rating = override?.rating;
      // Rating an exercise "as planned" without typing numbers changes nothing.
      const applied =
        override &&
        (override.weight != null || override.reps != null || (rating && rating !== 'ok'))
          ? override
          : undefined;
      // Reps that were actually left in reserve, according to the rating.
      const actualRir = rir + (rating ? RATING_RIR[rating] : 0);
      const history = (results[id] ??= []);
      const record = (planned: number, done: number) => {
        history.push({ planned, done });
        sessionResults.set(id, { planned, done });
      };
      // Re-anchors the estimate to `achieved`: a rise needs "2 per 2" and is capped at `ceiling`.
      const reanchor = (achieved: number, planned: number, ceiling: number): number => {
        record(planned, applied?.reps ?? planned);
        // "Easy" alone says the true capacity is higher, never lower: it changes nothing here.
        if (rating === 'easy' && applied?.weight == null && applied?.reps == null) return current;
        let value = achieved;
        if (achieved > current) {
          if (noRise || progressDecision(history, sessionsNeeded) === 'hold') return current;
          value = Math.min(achieved, ceiling);
        }
        capacity[id] = { value, week: session.week, source: 'edit' };
        return value;
      };

      let prescription: Prescription;
      // The easiest variant of its progression chain: nothing easier to fall back on.
      const easiest = !catalog.byId.has(exercise.progression?.easier ?? '');

      if (exercise.type === 'weighted') {
        const options = availableWeights(exercise, input);
        // The global scale applies to calculated loads only, never to the user's own numbers.
        const scaled = current * (anchor.source === 'edit' ? 1 : input.loadScale || 1);
        const effective = session.deload ? scaled * DELOAD_LOAD : scaled;
        let choice = pickLoad(effective, item.reps, rir, options);
        // Still on the baseline: the lightest weight at the range minimum, whatever the estimate.
        if (anchor.source === 'auto' && choice.note !== 'useEasierVariant') {
          choice = { weight: options[0] ?? 0, reps: item.reps.min };
          if (first && teen) choice.note = 'techniqueFirst';
        }

        if (applied) {
          const weight = applied.weight ?? choice.weight;
          const reps = applied.reps ?? choice.reps;
          let achieved = e1rm(weight, Math.max(1, reps), actualRir);
          if (session.deload) achieved /= DELOAD_LOAD;
          prescription = {
            type: 'weighted',
            weight,
            reps,
            options,
            capacity: reanchor(achieved, choice.reps, current * (1 + PROGRESSION.maxIncrease)),
            edited: true,
          };
        } else {
          record(choice.reps, choice.reps);
          prescription = {
            type: 'weighted',
            weight: choice.weight,
            reps: choice.reps,
            options,
            capacity: scaled,
            edited: false,
          };
          if (choice.note) prescription.note = choice.note;
        }
      } else if (exercise.type === 'reps') {
        const planned = session.deload
          ? Math.round((current - 4) * 0.8)
          : Math.round(current - rir);
        const start = fresh.has(id) && anchor.source === 'auto' ? item.reps.min : Infinity;
        // Never above range.max: a stronger person levels up instead (spec v2 §6.4). On the easiest
        // variant of its chain, never below range.min either (there is nothing easier to go to).
        const floor = easiest ? item.reps.min : 1;
        const reps = Math.max(floor, 1, Math.min(start, planned, item.reps.max));
        // Not the easiest variant and the estimate (deload left out) is under range.min: an easier one (spec v2 §6.4).
        const tooHard =
          !easiest && !applied && start === Infinity && Math.round(current - rir) < item.reps.min;

        if (applied) {
          const done = applied.reps ?? reps;
          const achieved = session.deload ? done / 0.8 + 4 + (actualRir - rir) : done + actualRir;
          prescription = {
            type: 'reps',
            reps: done,
            capacity: reanchor(Math.max(1, achieved), reps, current + PROGRESSION.repsStep),
            edited: true,
          };
        } else {
          record(reps, reps);
          prescription = { type: 'reps', reps, capacity: current, edited: false };
          if (!session.deload && start === Infinity && planned > item.reps.max)
            prescription.note = 'tooEasy';
          if (tooHard) prescription.note = 'useEasierVariant';
        }
      } else {
        const planned = (current * holdShare(rir, 0.5, session.deload)) / 5;
        const start = fresh.has(id) && anchor.source === 'auto' ? TIMED_MIN_SECONDS : Infinity;
        // On the easiest variant of its chain, never below TIMED_MIN_SECONDS (the "range.min" of a hold).
        const floor = easiest ? TIMED_MIN_SECONDS : 10;
        // stima (spec v2 §7.1): never above the 60 s the set counter can log, so what is planned can be logged.
        const seconds = Math.min(
          MAX_HOLD_SECONDS,
          Math.max(floor, Math.min(start, Math.round(planned) * 5)),
        );

        if (applied) {
          const done = applied.reps ?? seconds;
          prescription = {
            type: 'timed',
            seconds: done,
            capacity: reanchor(
              done / holdShare(actualRir, 0.4, session.deload),
              seconds,
              current + PROGRESSION.secondsStep,
            ),
            edited: true,
          };
        } else {
          record(seconds, seconds);
          prescription = { type: 'timed', seconds, capacity: current, edited: false };
          // Not the easiest variant and the hold (deload left out) is under the minimum: an easier one.
          if (
            !easiest &&
            start === Infinity &&
            Math.round((current * holdShare(rir, 0.5, false)) / 5) * 5 < TIMED_MIN_SECONDS
          )
            prescription.note = 'useEasierVariant';
        }
      }

      if (rating) prescription.rating = rating;
      return prescription;
    };

    const notices: SessionNotice[] = [];

    /** True when the lightest weight of `e` allows at least `range.min` reps (no side effects). */
    const feasible = (e: Exercise, range: RepRange): boolean => {
      if (e.type !== 'weighted') return true;
      const options = availableWeights(e, input);
      if (options.length === 0) return false;
      const known = capacity[e.id];
      const value = known?.value ?? input.carried[e.id] ?? baselineCapacity(e, input);
      const scaled = value * (known?.source === 'edit' ? 1 : input.loadScale || 1);
      const effective = session.deload ? scaled * DELOAD_LOAD : scaled;
      return pickLoad(effective, range, rir, options).note !== 'useEasierVariant';
    };

    /** Another exercise of the same zone that is doable and not too heavy, in plan order. */
    const replacement = (item: PlanItem, original: Exercise): PlanItem | undefined => {
      const zone = zoneOfPattern(item.pattern);
      const level = levelsAt(input.profile, session.id)[zone];
      const minor = input.profile.age !== null && input.profile.age < 14;
      const favored = new Set(input.focus.flatMap((group) => FOCUS_GROUPS[group]));
      // Never another variant of a chain already in the session.
      const chains = chainsOf(taken, catalog);
      const busy = patternsOf(taken, [original], catalog);
      const pool = catalog.list.filter(
        (e) =>
          e.id !== original.id &&
          !taken.has(e.id) &&
          !e.patterns.some((p) => busy.has(p)) &&
          !chains.has(chainKey(e, catalog.byId)) &&
          !input.excluded[e.id],
      );
      const patterns = [item.pattern, ...PATTERN_IDS.filter((p) => p !== item.pattern)].filter(
        (p) => zoneOfPattern(p) === zone,
      );
      for (const pattern of patterns) {
        const found = candidates(pattern, input.equipment, pool, favored, { level, minor }).filter(
          (e) => feasible(e, repRange(e, input.profile.goal, teen)),
        );
        const pick = found.find((e) => !e.swapOnly) ?? found[0];
        if (pick)
          return {
            ...item,
            pattern,
            exerciseId: pick.id,
            reps: repRange(pick, input.profile.goal, teen),
            rest: restSeconds(pick, input.profile.goal),
          };
      }
      return undefined;
    };

    // An exercise the fitness test measured (it or its chain) is not left out for one that is not (Andrea, 2026-12-04).
    const measuredByTest = (e: Exercise | undefined): boolean =>
      !!e && capacityFromTest(e, input.fitnessTest) !== undefined;
    // Exercises of the session pushed out by a measured one that went down its chain onto their pattern.
    const displaced = new Map<string, string>();

    const loadItem = (planned: PlanItem): LoadedItem[] => {
      unprocessed.delete(planned.exerciseId);
      const pushedOutBy = displaced.get(planned.exerciseId);
      if (pushedOutBy) {
        notices.push({
          kind: 'displaced',
          exerciseId: planned.exerciseId,
          replacedBy: pushedOutBy,
        });
        return [];
      }
      let item = planned;
      // Sets of the exercises this one pushed out: the zone keeps its volume, within the limits of one exercise.
      let inherited = 0;
      const original = catalog.byId.get(item.exerciseId);
      if (!original) throw new Error(`Unknown exercise id "${item.exerciseId}"`);
      let exercise = original;
      const back = input.easierSwaps?.find(
        (w) =>
          w.until !== undefined &&
          w.exerciseId === original.id &&
          session.id > w.until &&
          !restored.has(w),
      );
      if (back?.undone) restored.add(back);
      else if (back) {
        // The original is back after the easier variant: a fresh start at range.min, like after a level-up.
        restored.add(back);
        capacity[original.id] = {
          value: baselineCapacity(original, input),
          week: 0,
          source: 'auto',
        };
        fresh.add(original.id);
        notices.push({ kind: 'restored', exerciseId: original.id, replacedBy: back.easierId });
      }
      // The exercise needs equipment the person does not have (a saved custom day, equipment taken
      // away): another exercise of the same zone that is doable, else none, always with a notice.
      if (!hasEquipment(original, input.equipment)) {
        const other = replacement(item, original);
        if (!other) {
          notices.push({ kind: 'noEquipmentDropped', exerciseId: original.id });
          return [];
        }
        item = other;
        exercise = catalog.byId.get(other.exerciseId) ?? original;
        taken.add(exercise.id);
        notices.push({ kind: 'noEquipment', exerciseId: original.id, replacedBy: exercise.id });
      }
      let prescription = build(exercise, item);
      if (prescription.note === 'useEasierVariant' && prescription.type === 'weighted') {
        // Too heavy even with the lightest weight: an easier variant, else another exercise of the zone, else none.
        const lightest = prescription.type === 'weighted' ? (prescription.options[0] ?? 0) : 0;
        const easier = easierVariant(exercise, item.pattern, taken, input, catalog);
        if (easier) {
          taken.add(easier.id);
          const attempt = build(easier, item);
          if (attempt.note === 'useEasierVariant' && attempt.type === 'weighted')
            taken.delete(easier.id);
          else {
            exercise = easier;
            prescription = attempt;
          }
        }
        if (exercise === original) {
          const other = replacement(item, original);
          if (!other) {
            notices.push({ kind: 'dropped', exerciseId: original.id, weight: lightest });
            return [];
          }
          item = other;
          exercise = catalog.byId.get(other.exerciseId) ?? original;
          taken.add(exercise.id);
          prescription = build(exercise, item);
        }
        notices.push({
          kind: 'replaced',
          exerciseId: original.id,
          replacedBy: exercise.id,
          weight: lightest,
        });
      }

      if (prescription.note === 'useEasierVariant' && prescription.type !== 'weighted') {
        // A bodyweight variant below its range: down its chain while the estimate is under the minimum.
        const start = exercise;
        let step = exercise;
        // The easier step must not repeat the pattern of another exercise of the session.
        const own = [original, start];
        // A measured exercise does not give way to one that was not measured.
        // Never one already loaded, nor one with something recorded in this session.
        const yields = (id: string): boolean =>
          measuredByTest(start) &&
          !measuredByTest(catalog.byId.get(id)) &&
          unprocessed.has(id) &&
          !input.overrides[overrideKey(id, session.id)];
        const clashes = (e: Exercise | undefined): boolean => {
          const held = new Set([...taken].filter((id) => !yields(id)));
          const busy = patternsOf(held, [...own, step], catalog);
          return !!e && e.patterns.some((p) => busy.has(p));
        };
        for (let easier = chainEasier(step, taken, input, catalog); easier && !clashes(easier);) {
          taken.add(easier.id);
          exercise = easier;
          prescription = build(easier, item);
          if (prescription.note !== 'useEasierVariant') break;
          if (step !== start && step !== original) taken.delete(step.id);
          step = easier;
          own.push(step);
          easier = chainEasier(step, taken, input, catalog);
        }
        // Still under the minimum because the easier variant is already in this session: that one
        // trains the zone, so this exercise is left out (Andrea, 2026-12-04).
        const covered = exercise.progression?.easier;
        const coveredBy = catalog.byId.get(covered ?? '');
        if (
          prescription.note === 'useEasierVariant' &&
          covered &&
          (taken.has(covered) || clashes(coveredBy))
        ) {
          notices.push({ kind: 'covered', exerciseId: start.id, replacedBy: covered });
          return [];
        }
        // The note was only the signal to look for an easier variant.
        if (prescription.note === 'useEasierVariant') delete prescription.note;
        if (exercise !== start)
          for (const id of [...taken])
            if (
              yields(id) &&
              catalog.byId.get(id)?.patterns.some((p) => exercise.patterns.includes(p))
            ) {
              taken.delete(id);
              displaced.set(id, exercise.id);
              inherited = Math.max(
                inherited,
                session.items.find((other) => other.exerciseId === id)?.sets ?? 0,
              );
            }
        if (exercise !== start) {
          // A weighted exercise that was replaced and then went down the chain: one notice, the final exercise.
          const earlier = notices.find((n) => n.kind === 'replaced' && n.replacedBy === start.id);
          if (earlier) earlier.replacedBy = exercise.id;
          else notices.push({ kind: 'easier', exerciseId: start.id, replacedBy: exercise.id });
        }
      }

      if (
        prescription.type === 'weighted' &&
        warmupPending &&
        exercise.compound &&
        !session.deload
      ) {
        const working = prescription.weight;
        const ramp: WarmupSet[] = [
          { weight: nearestBelow(working * 0.5, prescription.options), reps: 8 },
          { weight: nearestBelow(working * 0.75, prescription.options), reps: 3 },
        ];
        prescription.warmup = ramp.filter((set) => set.weight < working);
        warmupPending = false;
      }
      let sets = item.sets;
      if (inherited > sets) {
        const level = levelsAt(input.profile, session.id)[zoneOf(exercise)];
        const favored = new Set(input.focus.flatMap((group) => FOCUS_GROUPS[group]));
        sets = Math.min(
          inherited,
          Math.max(
            sets,
            maxSets(level, exercise, isFavored(exercise, favored), input.profile.goal),
          ),
        );
      }
      const change = effect
        ? changesForNext(effect.feedback, effect.underTarget, exercise, sets)
        : undefined;
      if (change?.kind === 'dropSet') sets = Math.max(1, sets - 1);
      // Numbers the user logged themselves are never rewritten.
      if (change && !prescription.edited) {
        if (prescription.type === 'timed') {
          const s5 = prescription.seconds;
          if (change.kind === 'plusOneRep')
            prescription.seconds = Math.min(MAX_HOLD_SECONDS, s5 + PROGRESSION.secondsStep);
          if (change.kind === 'fewerReps')
            prescription.seconds = Math.max(5, Math.round((s5 * (1 - HARD_CUT)) / 5) * 5);
        } else {
          // "+1 rep" never goes above range.max (spec v2 §6.4).
          if (change.kind === 'plusOneRep')
            prescription.reps = Math.max(
              prescription.reps,
              Math.min(prescription.reps + PROGRESSION.repsStep, item.reps.max),
            );
          if (change.kind === 'fewerReps')
            prescription.reps = Math.max(1, Math.round(prescription.reps * (1 - HARD_CUT)));
        }
      }
      return [
        {
          ...item,
          sets,
          exerciseId: exercise.id,
          prescription,
          ...(change && change.kind !== 'none' && { change }),
        },
      ];
    };

    // A swap the person saved for an exercise they no longer have the equipment for: the plan fell
    // back on another exercise in silence, so they are told which one it was.
    for (const planned of session.items) {
      const swapId = input.swaps[planned.key];
      const swapped = swapId === undefined ? undefined : catalog.byId.get(swapId);
      if (swapped && swapped.id !== planned.exerciseId && !hasEquipment(swapped, input.equipment))
        notices.push({
          kind: 'noEquipment',
          exerciseId: swapped.id,
          replacedBy: planned.exerciseId,
        });
    }

    // Measured exercises first, so what they push out is known before the rest is worked out; the session keeps its order.
    const loaded: LoadedItem[][] = [];
    session.items
      .map((planned, index) => ({ planned, index }))
      .sort(
        (a, b) =>
          Number(!measuredByTest(catalog.byId.get(a.planned.exerciseId))) -
          Number(!measuredByTest(catalog.byId.get(b.planned.exerciseId))),
      )
      .forEach(({ planned, index }) => (loaded[index] = loadItem(planned)));
    const items = loaded.flat();

    if (finished) {
      recent.push(items.flatMap((i) => sessionResults.get(i.exerciseId) ?? []));
      pending = { feedback: ownFeedback, underTarget: shouldDropSet(recent) };
    }

    return { ...session, items, ...(notices.length > 0 && { notices }) };
  });

  return {
    ...plan,
    sessions: input.planMode === 'custom' ? sessions : balanceLoadedWeeks(sessions, input, catalog),
    capacity,
  };
}

/**
 * The rule "pull sets >= push sets" (see `balancePull`) on the loaded weeks: an exercise left out or
 * replaced while loading (e.g. one pushed out by a measured chain) can break what the plan had balanced.
 * Deload weeks are left as they are.
 */
export function balanceLoadedWeeks(
  sessions: readonly LoadedSession[],
  input: EngineInput,
  catalog: Catalog,
): LoadedSession[] {
  const byWeek = new Map<number, LoadedSession[]>();
  for (const s of sessions) byWeek.set(s.week, [...(byWeek.get(s.week) ?? []), s]);
  const balanced = new Map<string, LoadedItem[]>();
  for (const week of byWeek.values()) {
    if (week.some((s) => s.deload)) continue;
    const split = week.map((s) => s.id as TemplateId);
    // The sessions of the week stand in for the templates, each once.
    const asTemplates = (items: (s: LoadedSession) => LoadedItem[]) =>
      new Map(week.map((s) => [s.id as AutoTemplateId, { items: items(s), minutes: 0 }]));
    // Past sessions are not rebalanced again (spec v2 §6.5, Andrea 2026-12-04): done, gone by (the
    // date, not the id: a shifted session keeps its id) or with something recorded (the running one).
    const frozen = new Set(
      week
        .filter(
          (s) =>
            !!input.done?.[s.id] ||
            (input.today !== undefined && s.date < input.today) ||
            s.items.some((item) => input.overrides[overrideKey(item.exerciseId, s.id)]),
        )
        .map((s) => s.id as AutoTemplateId),
    );
    // They keep the balanced sets they were shown with, not the sets from before the balance;
    // the others are balanced around them, without changing them.
    const whole = balancePull(
      asTemplates((s) => s.items),
      split,
      input,
      catalog,
    );
    const setsOf = (plan: Map<AutoTemplateId, TemplatePlan>, s: LoadedSession) =>
      s.items.map((item, i) => ({
        ...item,
        sets: plan.get(s.id as AutoTemplateId)?.items[i]?.sets ?? item.sets,
      }));
    const done = balancePull(
      asTemplates((s) => (frozen.has(s.id as AutoTemplateId) ? setsOf(whole, s) : s.items)),
      split,
      input,
      catalog,
      frozen,
    );
    for (const s of week) balanced.set(s.id, setsOf(done, s));
  }
  return sessions.map((s) => (balanced.has(s.id) ? { ...s, items: balanced.get(s.id)! } : s));
}

/** The next session after `sessionId` that contains the exercise, with its item. */
export function nextOccurrence(
  sessions: readonly LoadedSession[],
  sessionId: string,
  exerciseId: string,
): { session: LoadedSession; item: LoadedItem } | undefined {
  const from = sessions.findIndex((s) => s.id === sessionId);
  for (const session of sessions.slice(from + 1)) {
    const item = session.items.find((i) => i.exerciseId === exerciseId);
    if (item) return { session, item };
  }
  return undefined;
}
