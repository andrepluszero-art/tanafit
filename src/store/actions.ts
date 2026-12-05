import { type IsoDate, toIsoDate } from '@/engine';

import { activatePartner, applyPatchFor, type Person, useAppStore } from './store';
import * as body from './transforms/body';
import * as exercises from './transforms/exercises';
import * as onboarding from './transforms/onboarding';
import * as sessions from './transforms/sessions';
import * as settings from './transforms/settings';
import * as social from './transforms/social';
import * as tracking from './transforms/tracking';
import * as workouts from './transforms/workouts';
import type { Patch, Snapshot } from './types';

/**
 * Everything the UI can do to the stored data of one person. Each action is a pure
 * transform from `./transforms` bound to the store.
 */
function createActions(person: Person) {
  /** Turns a pure transform into an action that updates and persists the person's data. */
  function bind<Args extends unknown[]>(transform: (snapshot: Snapshot, ...args: Args) => Patch) {
    return (...args: Args): void =>
      applyPatchFor(person, (snapshot) => transform(snapshot, ...args));
  }

  return {
    setProfile: bind(settings.setProfile),
    setSex: bind(settings.setSex),
    setBodyWeight: bind(settings.setBodyWeight),
    setLoadScale: bind(settings.setLoadScale),
    nudgeLoadScale: bind(settings.nudgeLoadScale),
    toggleTrainingDay: bind(settings.toggleTrainingDay),
    setSessionMinutes: bind(settings.setSessionMinutes),
    setFocus: bind(settings.setFocus),
    setPlanShape: bind(settings.setPlanShape),
    toggleEquipment: bind(settings.toggleEquipment),
    setEquipmentConfig: bind(settings.setEquipmentConfig),
    markBackedUp: bind(settings.markBackedUp),
    setVoice: bind(settings.setVoice),
    resetAdjustments: bind(settings.resetAdjustments),
    setPlanMode: bind(settings.setPlanMode),
    saveCustomDay: bind(settings.saveCustomDay),
    deleteCustomDay: bind(settings.deleteCustomDay),

    setAgeAndSex: bind(onboarding.setAgeAndSex),
    confirmMinor: bind(onboarding.confirmMinor),
    saveSafety: bind(onboarding.saveSafety),
    saveFitnessTest: bind(onboarding.saveFitnessTest),

    toggleSessionDone: bind(sessions.toggleSessionDone),
    completeSession: bind(sessions.completeSession),
    startNextBlock: (today: IsoDate): void => {
      if (person !== 'me') return applyPatchFor(person, (s) => sessions.startNextBlock(s, today));
      // The active partner's block starts too, from the shared sessions as they are before the owner's
      // plan restarts (their capacities are carried like the owner's).
      const { partner, state } = useAppStore.getState();
      const partnerPatch =
        partner && state.partner?.active && sessions.startNextBlock(partner, today);
      applyPatchFor('me', (s) => sessions.startNextBlock(s, today));
      if (partnerPatch) applyPatchFor('p2', () => partnerPatch);
    },
    moveSessionToToday: bind(sessions.moveSessionToToday),
    skipSession: bind(sessions.skipSession),
    unskipSession: bind(sessions.unskipSession),

    swapExercise: bind(exercises.swapExercise),
    swapToEasier: bind(exercises.swapToEasier),
    undoEasierSwap: bind(exercises.undoEasierSwap),
    excludeExercise: bind(exercises.excludeExercise),
    restoreExercise: bind(exercises.restoreExercise),
    editPrescription: bind(exercises.editPrescription),
    restoreCalculation: bind(exercises.restoreCalculation),

    logMeasurement: bind(body.logMeasurement),
    deleteMeasurement: bind(body.deleteMeasurement),

    logSet: bind(tracking.logSet),
    setEndFeedback: bind(tracking.setEndFeedback),

    startWorkout: bind(workouts.startWorkout),
    finishWorkout: bind(workouts.finishWorkout),
    cancelWorkout: bind(workouts.cancelWorkout),
    discardWorkout: bind(workouts.discardWorkout),
    addCoolDown: bind(workouts.addCoolDown),
    logCardio: bind(workouts.logCardio),

    setSocial: bind(social.setSocial),
    markShared: bind(social.markShared),
  };
}

export type Actions = ReturnType<typeof createActions>;

const byPerson: Partial<Record<Person, Actions>> = {};

/** The actions bound to one person's data. */
export function actionsFor(person: Person): Actions {
  return (byPerson[person] ??= createActions(person));
}

/**
 * The owner does a session alone while the partner has it open (a couple workout left halfway):
 * the partner's workout is discarded, with the sets logged so far, so that it does not stay open
 * for ever and block the next couple session. Does nothing for any other state of the partner.
 */
export function discardPartnerWorkout(sessionId: IsoDate): void {
  const { partner } = useAppStore.getState();
  const open = partner?.state.active;
  if (open?.kind === 'strength' && open.sessionId === sessionId)
    actionsFor('p2').discardWorkout(sessionId);
}

/**
 * Brings back a partner that was switched off. When the owner started a new block meanwhile, the
 * partner's data is a block behind: their next-block transition runs first (capacities carried over,
 * edits and shifts cleared, as for an active partner) and their block catches up with the owner's.
 */
export function reactivatePartner(): void {
  const { partner, state } = useAppStore.getState();
  if (partner && state.partner && !state.partner.active && partner.state.block < state.block) {
    const next = sessions.startNextBlock(partner, toIsoDate(new Date())).state;
    if (next) applyPatchFor('p2', () => ({ state: { ...next, block: state.block } }));
  }
  activatePartner();
}

/** The actions of the owner of the phone. */
export const actions = actionsFor('me');
