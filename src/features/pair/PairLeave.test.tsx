import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';

import { App } from '@/App';
import { PlanScreen } from '@/features/plan/PlanScreen';
import { FinishView } from '@/features/workout/FinishView';
import { WorkoutScreen } from '@/features/workout/WorkoutScreen';
import { i18n } from '@/i18n';
import { navigate } from '@/lib/router';
import {
  actions,
  actionsFor,
  addPartner,
  applyPatchFor,
  deactivatePartner,
  derivePlan,
  setPairDays,
  useAppStore,
} from '@/store';
import { TEST_TODAY } from '@/test/setup';

import { PairWorkoutScreen } from './PairWorkoutScreen';

// Wednesday 2026-10-14 (today) and Friday 2026-10-16: both pair days.
const get = () => useAppStore.getState();
const link = (name: string | RegExp) => screen.getByRole('link', { name });

beforeEach(async () => {
  await i18n.changeLanguage('it');
  navigate({ name: 'plan' }, { replace: true });
  actions.setPlanShape({ start: '2026-10-12' });
  addPartner('Giulia', TEST_TODAY);
  applyPatchFor('p2', ({ state }) => ({
    state: {
      ...state,
      setupDone: true,
      fitnessTest: { date: TEST_TODAY, push: null, chairStand: null, bridge: null, plank: null },
      safety: { flagged: false, date: TEST_TODAY },
      profile: {
        ...state.profile,
        age: 28,
        sex: 'female',
        levels: { push: 0, pull: 0, legs: 0, posterior: 0, core: 0 },
      },
    },
  }));
  setPairDays([2, 4], [0, 2, 4]);
});

/** One set in couple, then "Esci": both workouts stay open. */
function leaveHalfway() {
  const view = render(<PairWorkoutScreen sessionId={TEST_TODAY} />);
  fireEvent.click(screen.getByRole('button', { name: /Salta il riscaldamento/ }));
  fireEvent.click(screen.getByRole('button', { name: /^Fatte tutte/ }));
  view.unmount();
  expect(get().state.active?.sessionId).toBe(TEST_TODAY);
  expect(get().partner!.state.active?.sessionId).toBe(TEST_TODAY);
}

describe('uscire a metà da un allenamento di coppia', () => {
  it('Oggi e il banner "in corso" riportano alla coppia, non al solo', () => {
    leaveHalfway();
    render(<PlanScreen />);
    const hrefs = screen
      .getAllByRole('link')
      .map((a) => a.getAttribute('href'))
      .filter((href) => /coppia|allenamento/.test(href ?? ''));
    expect(hrefs.length).toBeGreaterThan(0);
    expect(hrefs.every((href) => href === `#/coppia/${TEST_TODAY}`)).toBe(true);
    expect(link("Continua l'allenamento")).toBeVisible();
    expect(screen.queryByRole('link', { name: /oggi senza partner/i })).toBeNull();
  });

  it('percorso completo: Esci, Piano, Continua e si riprende in coppia', () => {
    leaveHalfway();
    render(<App />);
    const resume = link("Continua l'allenamento");
    expect(resume).toHaveAttribute('href', `#/coppia/${TEST_TODAY}`);
    cleanup();
    render(<PairWorkoutScreen sessionId={TEST_TODAY} />);
    expect(screen.getByRole('heading', { name: 'Allenamento in corso' })).toBeVisible();
  });

  it('se il titolare finisce da solo, il workout aperto del partner resta e si sceglie: salvalo', () => {
    leaveHalfway();
    const session = derivePlan(get().state).plan.sessions.find((s) => s.id === TEST_TODAY)!;
    const theirs = derivePlan(get().partner!.state).plan.sessions.find((x) => x.id === TEST_TODAY)!;
    actionsFor('p2').logSet(TEST_TODAY, theirs.items[0]!.exerciseId, 0, 5);
    render(<FinishView session={session} startedAt={Date.now() - 60_000} />);
    expect(get().state.done[TEST_TODAY]).toBe(true);
    // Nothing is lost on its own.
    expect(get().partner!.state.active).not.toBeNull();
    expect(get().partner!.setLogs[TEST_TODAY]).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: "Salvalo com'è" }));
    expect(get().partner!.state.active).toBeNull();
    expect(get().partner!.state.done[TEST_TODAY]).toBe(true);
    expect(get().partner!.setLogs[TEST_TODAY]).toBeDefined();
    expect(screen.queryByRole('button', { name: "Salvalo com'è" })).toBeNull();
  });

  it('se il titolare finisce da solo, il workout aperto del partner si può scartare', () => {
    leaveHalfway();
    const session = derivePlan(get().state).plan.sessions.find((s) => s.id === TEST_TODAY)!;
    render(<FinishView session={session} startedAt={Date.now() - 60_000} />);
    fireEvent.click(screen.getByRole('button', { name: 'Scarta' }));
    fireEvent.click(screen.getByRole('button', { name: "Scarta l'allenamento" }));
    expect(get().partner!.state.active).toBeNull();
    expect(get().partner!.setLogs[TEST_TODAY]).toBeUndefined();
    expect(get().partner!.state.done[TEST_TODAY]).toBeUndefined();
  });

  it('se il titolare riprende o inizia da solo, prima si chiede del workout aperto del partner', () => {
    actionsFor('p2').startWorkout(
      { kind: 'strength', sessionId: TEST_TODAY },
      Date.now() - 600_000,
    );
    render(<WorkoutScreen sessionId={TEST_TODAY} />);
    expect(screen.queryByRole('button', { name: /Salta il riscaldamento/ })).toBeNull();
    expect(get().partner!.state.active).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: "Salvalo com'è" }));
    expect(get().partner!.state.done[TEST_TODAY]).toBe(true);
    expect(screen.getByRole('button', { name: /Salta il riscaldamento/ })).toBeVisible();
  });

  it('un allenamento di coppia lasciato a metà si riprende in coppia anche da /allenamento', () => {
    leaveHalfway();
    render(<WorkoutScreen sessionId={TEST_TODAY} />);
    expect(screen.getByRole('button', { name: 'Riprendi' })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Riprendi in coppia' }));
    expect(window.location.hash).toBe(`#/coppia/${TEST_TODAY}`);
    expect(get().partner!.state.active).not.toBeNull();
  });

  it("da solo, senza partner aperto non c'è «Riprendi in coppia»", () => {
    actions.startWorkout({ kind: 'strength', sessionId: TEST_TODAY }, Date.now() - 600_000);
    render(<WorkoutScreen sessionId={TEST_TODAY} />);
    expect(screen.getByRole('button', { name: 'Riprendi' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Riprendi in coppia' })).toBeNull();
  });

  it('con il partner disattivato il suo workout aperto non viene proposto', () => {
    actionsFor('p2').startWorkout(
      { kind: 'strength', sessionId: TEST_TODAY },
      Date.now() - 600_000,
    );
    deactivatePartner();
    render(<WorkoutScreen sessionId={TEST_TODAY} />);
    expect(screen.queryByRole('button', { name: "Salvalo com'è" })).toBeNull();
    expect(screen.getByRole('button', { name: /Salta il riscaldamento/ })).toBeVisible();
  });

  it('con aperto solo il workout del partner si può salvare o scartare', () => {
    actionsFor('p2').startWorkout(
      { kind: 'strength', sessionId: TEST_TODAY },
      Date.now() - 600_000,
    );
    render(<PairWorkoutScreen sessionId={TEST_TODAY} />);
    expect(screen.queryByText('Hai già un altro allenamento in corso.')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Scarta' }));
    fireEvent.click(screen.getByRole('button', { name: "Scarta l'allenamento" }));
    expect(get().partner!.state.active).toBeNull();
    expect(screen.getByRole('button', { name: /Salta il riscaldamento/ })).toBeVisible();
  });

  it("salvato com'è: il partner risulta aver fatto la sessione", () => {
    actionsFor('p2').startWorkout(
      { kind: 'strength', sessionId: TEST_TODAY },
      Date.now() - 600_000,
    );
    render(<PairWorkoutScreen sessionId={TEST_TODAY} />);
    fireEvent.click(screen.getByRole('button', { name: "Salvalo com'è" }));
    expect(get().partner!.state.active).toBeNull();
    expect(get().partner!.state.done[TEST_TODAY]).toBe(true);
  });

  describe("salvato com'è: gli esercizi mai iniziati non contano", () => {
    const partnerFirst = () =>
      derivePlan(get().partner!.state).plan.sessions.find((s) => s.id === TEST_TODAY)!.items[0]!;
    const startPartner = () => {
      actionsFor('p2').startWorkout(
        { kind: 'strength', sessionId: TEST_TODAY },
        Date.now() - 600_000,
      );
      actionsFor('p2').logSet(TEST_TODAY, partnerFirst().exerciseId, 0, 6);
    };
    const recorded = () => get().partner!.history.map((entry) => entry.exerciseId);

    it('scegliendo prima di allenarsi da soli', () => {
      startPartner();
      render(<WorkoutScreen sessionId={TEST_TODAY} />);
      fireEvent.click(screen.getByRole('button', { name: "Salvalo com'è" }));
      expect(get().partner!.state.done[TEST_TODAY]).toBe(true);
      expect(recorded()).toEqual([partnerFirst().exerciseId]);
    });

    it('con aperto solo il workout del partner', () => {
      startPartner();
      render(<PairWorkoutScreen sessionId={TEST_TODAY} />);
      fireEvent.click(screen.getByRole('button', { name: "Salvalo com'è" }));
      expect(recorded()).toEqual([partnerFirst().exerciseId]);
    });
  });
});
