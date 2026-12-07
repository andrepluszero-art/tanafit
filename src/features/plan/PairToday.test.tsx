import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';

import { App } from '@/App';
import { PairWorkoutScreen } from '@/features/pair/PairWorkoutScreen';
import { ProgressScreen } from '@/features/progress/ProgressScreen';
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
  setViewed,
  useAppStore,
} from '@/store';
import { TEST_TODAY } from '@/test/setup';

import { PlanScreen } from './PlanScreen';

const get = () => useAppStore.getState();
const partnerState = () => {
  const partner = get().partner;
  if (!partner) throw new Error('no partner');
  return partner.state;
};

// The tests run on Wednesday 2026-10-14; the owner trains on Monday, Wednesday and Friday.
beforeEach(async () => {
  await i18n.changeLanguage('it');
  navigate({ name: 'plan' }, { replace: true });
  // The plan has begun, so today's Wednesday is a session.
  actions.setPlanShape({ start: '2026-10-12' });
});

/** Giulia: a beginner adult who has done the first launch. */
function addReadyPartner(pairDays: number[] = [2]) {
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
  setPairDays(pairDays, [0, 2, 4]);
}

const COUPLE_TEXTS = [/in coppia/i, /oggi senza partner/i, /giulia/i, /partner/i];

describe('senza partner nulla della coppia compare', () => {
  it('Piano e Progressi sono quelli di sempre', () => {
    const { unmount } = render(<PlanScreen />);
    expect(screen.getByRole('link', { name: "Inizia l'allenamento" })).toBeVisible();
    for (const text of COUPLE_TEXTS) expect(document.body.textContent).not.toMatch(text);
    expect(screen.queryByRole('radiogroup')).toBeNull();
    expect(screen.queryByRole('group', { name: 'Di chi sono i dati' })).toBeNull();
    unmount();

    render(<ProgressScreen />);
    for (const text of COUPLE_TEXTS) expect(document.body.textContent).not.toMatch(text);
    expect(screen.queryByRole('group', { name: 'Di chi sono i dati' })).toBeNull();
  });

  it('anche con un partner rimosso (dati tenuti)', () => {
    addReadyPartner();
    deactivatePartner();
    render(<PlanScreen />);
    expect(screen.getByRole('link', { name: "Inizia l'allenamento" })).toBeVisible();
    for (const text of COUPLE_TEXTS) expect(document.body.textContent).not.toMatch(text);
    expect(screen.queryByRole('group', { name: 'Di chi sono i dati' })).toBeNull();
  });
});

describe('card Oggi in coppia', () => {
  it('compare di un giorno in coppia, con i due nomi e i tre tasti', () => {
    addReadyPartner([2]);
    render(<PlanScreen />);
    const hero = screen.getByText('Oggi in coppia').closest('section')!;
    expect(within(hero).getByText('Oggi in coppia')).toBeVisible();
    expect(within(hero).getByText('Giulia')).toBeVisible();
    expect(within(hero).getByText('G')).toBeVisible();
    expect(within(hero).getByText('Tu')).toBeVisible();
    expect(within(hero).getByRole('link', { name: 'Inizia in coppia' })).toHaveAttribute(
      'href',
      '#/coppia/2026-10-14',
    );
    expect(within(hero).getByRole('link', { name: 'Oggi senza partner' })).toHaveAttribute(
      'href',
      '#/allenamento/2026-10-14',
    );
    expect(within(hero).queryByRole('link', { name: "Inizia l'allenamento" })).toBeNull();
    // The usual way to do another session today is still there.
    expect(within(hero).getByRole('button', { name: 'Cambia' })).toBeVisible();
  });

  it('non compare in un giorno da solo', () => {
    addReadyPartner([0]);
    render(<PlanScreen />);
    expect(screen.getByRole('link', { name: "Inizia l'allenamento" })).toBeVisible();
    expect(screen.queryByText('Oggi in coppia')).toBeNull();
    expect(screen.queryByRole('link', { name: 'Inizia in coppia' })).toBeNull();
  });

  it('non compare se il partner non ha finito il primo avvio', () => {
    addReadyPartner([2]);
    applyPatchFor('p2', ({ state }) => ({ state: { ...state, fitnessTest: null } }));
    render(<PlanScreen />);
    expect(screen.queryByRole('link', { name: 'Inizia in coppia' })).toBeNull();
    expect(screen.getByRole('link', { name: "Inizia l'allenamento" })).toBeVisible();
  });

  it('non compare se il partner ha risposto sì alle domande di sicurezza', () => {
    addReadyPartner([2]);
    applyPatchFor('p2', ({ state }) => ({
      state: { ...state, safety: { flagged: true, date: TEST_TODAY } },
    }));
    render(<PlanScreen />);
    expect(screen.queryByRole('link', { name: 'Inizia in coppia' })).toBeNull();
  });

  it('non compare se chi ha il telefono ha già cominciato da solo', () => {
    addReadyPartner([2]);
    const first = derivePlan(get().state).plan.sessions.find((x) => x.id === '2026-10-14');
    actions.logSet('2026-10-14', first?.items[0]?.exerciseId ?? '', 0, 8);
    render(<PlanScreen />);
    expect(screen.queryByRole('link', { name: 'Inizia in coppia' })).toBeNull();
  });

  it('"Inizia in coppia" apre la schermata della coppia', async () => {
    addReadyPartner([2]);
    render(<App />);
    await userEvent.click(await screen.findByRole('link', { name: 'Inizia in coppia' }));
    expect(window.location.hash).toBe('#/coppia/2026-10-14');
    expect(await screen.findByRole('heading', { name: 'Allenamento in coppia' })).toBeVisible();
  });

  it('"Oggi senza partner" avvia il solito allenamento da solo', async () => {
    addReadyPartner([2]);
    render(<App />);
    await userEvent.click(await screen.findByRole('link', { name: 'Oggi senza partner' }));
    expect(window.location.hash).toBe('#/allenamento/2026-10-14');
    expect(screen.queryByRole('heading', { name: 'Allenamento in coppia' })).toBeNull();
    expect(await screen.findByRole('button', { name: /Inizia/ })).toBeVisible();
    // The partner's session of the day is skipped.
    expect(get().partner!.state.skipped['2026-10-14']).toBe(true);
    expect(get().state.skipped['2026-10-14']).toBeUndefined();
  });

  it('dopo "Oggi senza partner" si può tornare in coppia, finché non si parte da soli', async () => {
    addReadyPartner([2]);
    render(<PlanScreen />);
    await userEvent.click(screen.getByRole('link', { name: 'Oggi senza partner' }));
    expect(get().partner!.state.skipped['2026-10-14']).toBe(true);
    expect(screen.queryByRole('link', { name: 'Inizia in coppia' })).toBeNull();
    await userEvent.click(
      screen.getByRole('button', { name: 'Annulla: oggi in coppia con Giulia' }),
    );
    expect(get().partner!.state.skipped['2026-10-14']).toBeUndefined();
    expect(screen.getByRole('link', { name: 'Inizia in coppia' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Annulla: oggi in coppia con Giulia' })).toBeNull();
  });

  it('iniziare comunque in coppia lo stesso giorno toglie il "senza partner"', async () => {
    addReadyPartner([2]);
    actionsFor('p2').skipSession('2026-10-14');
    render(<PairWorkoutScreen sessionId="2026-10-14" />);
    await userEvent.click(screen.getByRole('button', { name: /Salta il riscaldamento/ }));
    expect(get().partner!.state.skipped['2026-10-14']).toBeUndefined();
    expect(get().partner!.state.active?.sessionId).toBe('2026-10-14');
  });
});

describe('selettore della persona', () => {
  it('c è solo con un partner attivo e porta il nome di entrambe le persone', () => {
    addReadyPartner();
    render(<PlanScreen />);
    const group = screen.getByRole('group', { name: 'Di chi sono i dati' });
    expect(within(group).getByRole('radio', { name: 'Tu' })).toBeChecked();
    expect(within(group).getByRole('radio', { name: 'Giulia' })).not.toBeChecked();
  });

  it('nel Piano mostra le sessioni in coppia del partner, in sola lettura', async () => {
    addReadyPartner([2]);
    render(<PlanScreen />);
    await userEvent.click(screen.getByRole('radio', { name: 'Giulia' }));
    expect(get().viewed).toBe('p2');
    expect(screen.getByRole('heading', { name: 'Piano in coppia di Giulia' })).toBeVisible();
    const expected = derivePlan(partnerState()).plan.sessions;
    expect(expected.length).toBeGreaterThan(0);
    const list = screen.getByRole('list', { name: 'Piano in coppia di Giulia' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(expected.length);
    // Nothing that edits the owner's calendar or sends anything on the partner's behalf.
    expect(screen.queryByRole('link', { name: /Modifica le mie schede|Cardio/ })).toBeNull();
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(screen.queryByText('Oggi in coppia')).toBeNull();

    await userEvent.click(screen.getByRole('radio', { name: 'Tu' }));
    expect(get().viewed).toBe('me');
    expect(screen.getByRole('link', { name: 'Inizia in coppia' })).toBeVisible();
  });

  it('un partner senza piano in coppia lo dice e rimanda a Modifica piano', () => {
    addReadyPartner([]);
    setViewed('p2');
    render(<PlanScreen />);
    expect(screen.getByText(/non ha ancora sessioni in coppia/)).toBeVisible();
    expect(screen.getByRole('link', { name: 'Scegli i giorni in coppia' })).toHaveAttribute(
      'href',
      '#/modifica',
    );
  });

  it('un partner con il primo avvio a metà non ha un piano', () => {
    addReadyPartner([2]);
    applyPatchFor('p2', ({ state }) => ({ state: { ...state, fitnessTest: null } }));
    setViewed('p2');
    render(<PlanScreen />);
    expect(screen.getByText(/primo avvio di Giulia non è finito/)).toBeVisible();
  });

  it('nei Progressi cambia lo storico mostrato', async () => {
    addReadyPartner([2]);
    applyPatchFor('p2', ({ state, workouts }) => ({
      state,
      workouts: [
        ...workouts,
        {
          id: 'c:p2',
          kind: 'cardio' as const,
          date: '2026-10-13',
          startedAt: Date.parse('2026-10-13T10:00:00'),
          minutes: 30,
          activity: 'run' as const,
          rpe: 5,
          kcal: 120,
        },
      ],
    }));
    render(<ProgressScreen />);
    // The owner has no workouts: no consistency panel.
    expect(screen.queryByText('Costanza')).toBeNull();
    expect(screen.queryByRole('img', { name: /nell'ultimo semestre|ultimi 6 mesi/i })).toBeNull();
    await userEvent.click(screen.getByRole('radio', { name: 'Giulia' }));
    expect(screen.getByRole('img', { name: /1 allenament/ })).toBeVisible();
    expect(screen.getByText('Giulia', { selector: 'p span' })).toBeVisible();
    await userEvent.click(screen.getByRole('radio', { name: 'Tu' }));
    expect(screen.queryByRole('img', { name: /1 allenament/ })).toBeNull();
  });
});
