import { weekday } from './dates';
import { levelsAt } from './fitnessTest';
import { computeLoads } from './loads';
import { buildPlan, fillTemplate } from './plan';
import type {
  AutoTemplateId,
  Catalog,
  EngineInput,
  IsoDate,
  LoadedPlan,
  SessionNotice,
} from './types';

/**
 * The input of the partner's plan: their own person (profile, test, levels, safety, history,
 * adjustments) on the host's calendar and kit (schedule, equipment, shifts, plan mode, personal
 * days, focus, duration). With the host's training days the split and the slot keys match.
 */
export function pairInput(host: EngineInput, partner: EngineInput): EngineInput {
  return {
    ...partner,
    schedule: host.schedule,
    equipment: host.equipment,
    equipmentConfig: host.equipmentConfig,
    shifts: host.shifts,
    planMode: host.planMode,
    customPlan: host.customPlan,
    focus: host.focus,
    // A slot with no variant for the partner falls back to another pattern of its zone.
    zoneFallback: true,
  };
}

/**
 * The partner's plan with their own loads. Sessions have the host's ids, dates and templates.
 * Sessions on days that are not shared are removed before the loads are computed, so the partner
 * progresses only with the shared ones. A slot of the host's session that nothing fits for the
 * partner, not even another pattern of its zone, is left out with a `dropped` notice.
 */
export function buildPairPlan(
  host: EngineInput,
  partner: EngineInput,
  pairDays: readonly number[],
  catalog: Catalog,
  today?: IsoDate,
): LoadedPlan {
  const input = pairInput(host, partner);
  const plan = buildPlan(input, catalog);
  const shared = {
    ...plan,
    sessions: plan.sessions.filter((s) => pairDays.includes(weekday(s.id))),
  };
  const loaded = computeLoads(shared, today ? { ...input, today } : input, catalog);

  // Which slots the partner's template has an exercise for (before the time budget trims it).
  const hostSessions = new Map(buildPlan(host, catalog).sessions.map((s) => [s.id, s]));
  const picked = new Map<string, Set<string>>();
  const picksOf = (template: AutoTemplateId, levelsKey: string, leveled: EngineInput) => {
    const key = `${template}|${levelsKey}`;
    let keys = picked.get(key);
    if (!keys) {
      keys = new Set(fillTemplate(template, leveled, catalog).map((pick) => pick.key));
      picked.set(key, keys);
    }
    return keys;
  };

  const sessions = loaded.sessions.map((session) => {
    const own = new Set(session.items.map((item) => item.key));
    const levels = levelsAt(input.profile, session.id);
    const leveled = { ...input, profile: { ...input.profile, levels } };
    const slots =
      input.planMode === 'custom'
        ? undefined
        : picksOf(session.template as AutoTemplateId, JSON.stringify(levels), leveled);
    const dropped: SessionNotice[] = (hostSessions.get(session.id)?.items ?? [])
      .filter((item) => !own.has(item.key) && !slots?.has(item.key))
      .map((item) => ({ kind: 'dropped', exerciseId: item.exerciseId }));
    return dropped.length === 0
      ? session
      : { ...session, notices: [...(session.notices ?? []), ...dropped] };
  });
  return { ...loaded, sessions };
}
