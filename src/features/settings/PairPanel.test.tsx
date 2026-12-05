import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';

import { App } from '@/App';
import { i18n } from '@/i18n';
import { navigate } from '@/lib/router';
import { addPartner, applyPatchFor, useAppStore } from '@/store';
import { TEST_TODAY } from '@/test/setup';

import { SettingsScreen } from './SettingsScreen';

const get = () => useAppStore.getState();
const click = (name: string | RegExp) => userEvent.click(screen.getByRole('button', { name }));

beforeEach(async () => {
  await i18n.changeLanguage('it');
  navigate({ name: 'plan' }, { replace: true });
});

/** A partner who is added but has not done the first launch yet. */
function addGiulia() {
  addPartner('Giulia', TEST_TODAY);
}

describe('Allenarsi in due: senza partner', () => {
  it('è una riga di spiegazione e il tasto Aggiungi partner', () => {
    render(<SettingsScreen />);
    const section = screen.getByRole('region', { name: 'Allenarsi in due' });
    expect(within(section).getByText(/Un'altra persona si allena con te/)).toBeVisible();
    expect(within(section).getByRole('button', { name: 'Aggiungi partner' })).toBeVisible();
    expect(within(section).queryByRole('button', { name: 'Rimuovi partner' })).toBeNull();
    expect(screen.queryByText('Giorni in coppia')).toBeNull();
  });

  it('chiede il nome, poi apre il primo avvio del partner', async () => {
    render(<SettingsScreen />);
    await click('Aggiungi partner');
    await click('Continua');
    expect(screen.getByRole('alert')).toHaveTextContent('Scrivi un nome');
    expect(get().state.partner).toBeFalsy();
    await userEvent.type(screen.getByLabelText('Come si chiama?'), 'Giulia');
    await click('Continua');
    expect(get().state.partner).toMatchObject({ name: 'Giulia', active: true, pairDays: [] });
    expect(get().partner?.state.personId).toBe('p2');
    expect(window.location.hash).toBe('#/benvenuto?persona=p2');
  });

  it('Annulla chiude il modulo senza creare nessuno', async () => {
    render(<SettingsScreen />);
    await click('Aggiungi partner');
    await click('Annulla');
    expect(screen.getByRole('button', { name: 'Aggiungi partner' })).toBeVisible();
    expect(get().state.partner).toBeFalsy();
  });
});

describe('Allenarsi in due: con il partner', () => {
  it('mostra nome, iniziale e il primo avvio da finire', async () => {
    addGiulia();
    render(<SettingsScreen />);
    const section = screen.getByRole('region', { name: 'Allenarsi in due' });
    expect(within(section).getByText('Giulia', { selector: 'span' })).toBeVisible();
    expect(within(section).getByText('G')).toBeVisible();
    expect(within(section).getByText(/Il primo avvio di Giulia non è finito/)).toBeVisible();
    await click('Continua il primo avvio');
    expect(window.location.hash).toBe('#/benvenuto?persona=p2');
  });

  it('i giorni in coppia si scelgono solo tra i giorni di chi ha il telefono', async () => {
    addGiulia();
    render(<SettingsScreen />);
    const section = screen.getByRole('region', { name: 'Allenarsi in due' });
    // The owner trains Monday, Wednesday and Friday.
    const days = within(section)
      .getAllByRole('button', { pressed: false })
      .filter((b) => /^(lun|mer|ven)/i.test(b.textContent ?? ''));
    expect(days).toHaveLength(3);
    expect(within(section).queryByRole('button', { name: /^mar/i })).toBeNull();
    expect(within(section).getByText(/Gli altri tuoi giorni restano senza partner/)).toBeVisible();

    await userEvent.click(days[0]!);
    expect(get().state.partner?.pairDays).toEqual([0]);
    expect(within(section).getByRole('button', { pressed: true })).toHaveTextContent(/lun/i);
    await userEvent.click(days[2]!);
    expect(get().state.partner?.pairDays).toEqual([0, 4]);
    await userEvent.click(within(section).getAllByRole('button', { pressed: true })[0]!);
    expect(get().state.partner?.pairDays).toEqual([4]);
  });

  it('un giorno tolto a chi ha il telefono esce anche dai giorni in coppia', async () => {
    addGiulia();
    const { actions } = await import('@/store');
    actions.toggleTrainingDay(0);
    actions.toggleTrainingDay(0);
    render(<SettingsScreen />);
    await userEvent.click(screen.getAllByRole('button', { pressed: false, name: /^lun/i })[0]!);
    expect(get().state.partner?.pairDays).toEqual([0]);
    actions.toggleTrainingDay(0);
    expect(get().state.partner?.pairDays).toEqual([]);
  });

  it('cambia il nome del partner', async () => {
    addGiulia();
    render(<SettingsScreen />);
    const field = screen.getByLabelText('Nome del partner');
    await userEvent.clear(field);
    await userEvent.type(field, 'Giulietta');
    await userEvent.tab();
    expect(get().state.partner?.name).toBe('Giulietta');
    expect(get().partner?.state.name).toBe('Giulietta');
  });

  it('segnala un partner che ha risposto sì alle domande di sicurezza', () => {
    addGiulia();
    applyPatchFor('p2', ({ state }) => ({
      state: {
        ...state,
        profile: { ...state.profile, age: 30 },
        safety: { flagged: true, date: TEST_TODAY },
      },
    }));
    render(<SettingsScreen />);
    expect(screen.getByRole('alert')).toHaveTextContent(/non si allena in coppia/);
    expect(screen.getByRole('button', { name: 'Rifai le domande' })).toBeVisible();
  });

  it('Rimuovi partner: tieni i dati, poi Riattiva', async () => {
    addGiulia();
    render(<SettingsScreen />);
    await userEvent.click(screen.getAllByRole('button', { pressed: false, name: /^lun/i })[0]!);
    await click('Rimuovi partner');
    await click('Rimuovi e tieni i dati');
    expect(get().state.partner).toMatchObject({ active: false, pairDays: [0] });
    expect(get().partner).not.toBeNull();
    expect(screen.getByText(/I suoi dati sono ancora su questo telefono/)).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Aggiungi partner' })).toBeNull();

    await click('Riattiva Giulia');
    expect(get().state.partner).toMatchObject({ active: true, pairDays: [0] });
    expect(screen.getByRole('button', { name: 'Rimuovi partner' })).toBeVisible();
  });

  it('Rimuovi partner: cancella anche i dati, dopo la conferma', async () => {
    addGiulia();
    render(<SettingsScreen />);
    await click('Rimuovi partner');
    await click('Rimuovi e cancella i dati');
    // Nothing is deleted until the dialog is confirmed.
    expect(get().state.partner).toMatchObject({ active: true });
    const dialog = screen.getByRole('dialog', { name: 'Cancellare i dati di Giulia?' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Annulla' }));
    expect(get().partner).not.toBeNull();

    await click('Rimuovi e cancella i dati');
    await userEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', {
        name: 'Sì, cancella i dati di Giulia',
      }),
    );
    expect(get().partner).toBeNull();
    expect(get().state.partner).toBeUndefined();
    expect(screen.getByRole('button', { name: 'Aggiungi partner' })).toBeVisible();
  });

  it('un partner rimosso con i dati tenuti si può anche cancellare', async () => {
    addGiulia();
    render(<SettingsScreen />);
    await click('Rimuovi partner');
    await click('Rimuovi e tieni i dati');
    await click('Cancella i dati di Giulia');
    await userEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', {
        name: 'Sì, cancella i dati di Giulia',
      }),
    );
    expect(get().partner).toBeNull();
  });
});

describe('primo avvio del partner', () => {
  const state = () => {
    const partner = get().partner;
    if (!partner) throw new Error('no partner');
    return partner.state;
  };

  async function open() {
    addGiulia();
    navigate({ name: 'benvenuto', person: 'p2' }, { replace: true });
    render(<App />);
    expect(await screen.findByText('Il primo avvio di Giulia', { selector: 'h1' })).toBeVisible();
  }

  it('porta la banda del partner e fa le domande a lui, non a chi ha il telefono', async () => {
    await open();
    expect(screen.getByText('Giulia', { selector: 'span' })).toBeVisible();
    await click('Avanti');
    expect(screen.getByRole('heading', { name: 'Quanti anni ha Giulia?' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Annulla' })).toBeVisible();
  });

  it('adulto: età, domande, test; niente attrezzi e giorni; i dati di chi ha il telefono restano', async () => {
    const owner = get().state;
    await open();
    await click('Avanti');
    await userEvent.type(screen.getByLabelText('Età di Giulia'), '34');
    await click('Avanti');
    // Her own weight, for her calories: no sample weight before it.
    expect(screen.getByRole('heading', { name: 'Quanto pesa Giulia?' })).toBeVisible();
    expect(state().bodyWeights).toEqual([]);
    await userEvent.type(screen.getByLabelText('Peso di Giulia, kg'), '62');
    await click('Avanti');
    expect(state().bodyWeights).toEqual([{ date: TEST_TODAY, kg: 62 }]);
    expect(get().state.bodyWeights).toEqual(owner.bodyWeights);
    // Straight to the safety questions: the equipment is shared.
    expect(
      screen.getByRole('heading', { name: 'Qualche domanda sulla salute di Giulia' }),
    ).toBeVisible();
    expect(screen.queryByRole('heading', { name: 'Attrezzi e giorni' })).toBeNull();
    for (let i = 0; i < 6; i++) await click('No');
    for (let i = 0; i < 5; i++) await click('Salta prova');
    expect(screen.getByRole('heading', { name: 'Test salvato' })).toBeVisible();
    expect(state()).toMatchObject({ profile: { age: 34 }, safety: { flagged: false } });
    expect(state().fitnessTest).not.toBeNull();
    // The owner is untouched.
    expect(get().state.profile).toEqual(owner.profile);
    expect(get().state.equipment).toEqual(owner.equipment);
    expect(get().state.safety).toEqual(owner.safety);
    await click('Torna alle impostazioni');
    expect(window.location.hash).toBe('#/settings');
  });

  it('di 12 anni: serve la conferma del genitore, come per chi ha il telefono', async () => {
    await open();
    await click('Avanti');
    await userEvent.type(screen.getByLabelText('Età di Giulia'), '12');
    await click('Avanti');
    // Skipping the weight leaves her without one.
    await click('Salta');
    expect(state().bodyWeights).toEqual([]);
    expect(screen.getByRole('heading', { name: 'Con Giulia serve un genitore' })).toBeVisible();
    expect(state().minorAck).toBeNull();
    await click('Un genitore è con Giulia');
    expect(state().minorAck).not.toBeNull();
    expect(
      screen.getByRole('heading', { name: 'Qualche domanda sulla salute di Giulia' }),
    ).toBeVisible();
  });

  it('un sì alle domande di sicurezza ferma il partner: niente piano in coppia', async () => {
    await open();
    await click('Avanti');
    await userEvent.type(screen.getByLabelText('Età di Giulia'), '40');
    await click('Avanti');
    await click('Salta');
    await click('Sì');
    expect(
      screen.getByRole('heading', {
        name: /Giulia: prima di iniziare, meglio parlarne con un medico/,
      }),
    ).toBeVisible();
    expect(screen.getByText(/non può allenarsi in coppia/)).toBeVisible();
    expect(screen.queryByRole('link', { name: 'Fai lo stretching leggero' })).toBeNull();
    expect(state().safety?.flagged).toBe(true);
    const { derivePlan } = await import('@/store');
    expect(derivePlan(state()).plan.sessions).toHaveLength(0);
  });

  it('Annulla torna alle impostazioni e tiene il partner a metà, da continuare', async () => {
    await open();
    await click('Avanti');
    await userEvent.type(screen.getByLabelText('Età di Giulia'), '34');
    await click('Annulla');
    expect(window.location.hash).toBe('#/settings');
    expect(get().state.partner).toMatchObject({ name: 'Giulia', active: true });
    expect(state().profile.age).toBe(34);
  });

  it('senza partner attivo la strada del partner rimanda alle impostazioni', async () => {
    navigate({ name: 'benvenuto', person: 'p2' }, { replace: true });
    render(<App />);
    expect(await screen.findByRole('heading', { name: 'Impostazioni' })).toBeVisible();
    expect(window.location.hash).toBe('#/settings');
  });
});

describe('modalità coppia invisibile senza partner', () => {
  it('il primo avvio di chi ha il telefono non la nomina', async () => {
    const { createSampleSnapshot } = await import('@/store/defaults');
    useAppStore.setState(createSampleSnapshot(TEST_TODAY));
    render(<App />);
    expect(
      await screen.findByRole('heading', { name: 'Ti diamo il benvenuto in TanaFit' }),
    ).toBeVisible();
    expect(document.body.textContent).not.toMatch(/partner|coppia|in due/i);
  });
});

describe('peso del partner', () => {
  it('si modifica dalle impostazioni e vale solo per lui', async () => {
    addGiulia();
    const owner = get().state.bodyWeights;
    render(<SettingsScreen />);
    const field = screen.getByLabelText('Peso di Giulia, kg');
    await userEvent.type(field, '58');
    await userEvent.tab();
    expect(get().partner?.state.bodyWeights).toEqual([{ date: TEST_TODAY, kg: 58 }]);
    expect(get().state.bodyWeights).toEqual(owner);
  });
});

describe('obiettivo del partner', () => {
  const goalOf = () => get().partner?.state.profile.goal;

  it('si sceglie al primo avvio, insieme al peso, e vale solo per lui', async () => {
    const owner = get().state.profile.goal;
    addGiulia();
    navigate({ name: 'benvenuto', person: 'p2' }, { replace: true });
    render(<App />);
    await click('Avanti');
    await userEvent.type(screen.getByLabelText('Età di Giulia'), '34');
    await click('Avanti');
    const group = screen.getByRole('group', { name: 'Obiettivo di Giulia' });
    await userEvent.click(within(group).getByRole('radio', { name: 'Forza' }));
    expect(goalOf()).toBe('strength');
    expect(get().state.profile.goal).toBe(owner);
  });

  it('si cambia dalle impostazioni, in Allenarsi in due', async () => {
    const owner = get().state.profile.goal;
    addGiulia();
    render(<SettingsScreen />);
    const section = screen.getByRole('region', { name: 'Allenarsi in due' });
    const group = within(section).getByRole('group', { name: 'Obiettivo di Giulia' });
    await userEvent.click(within(group).getByRole('radio', { name: 'Resistenza e definizione' }));
    expect(goalOf()).toBe('endurance');
    expect(get().state.profile.goal).toBe(owner);
    await userEvent.click(within(group).getByRole('radio', { name: 'Aumento muscolare' }));
    expect(goalOf()).toBe('hypertrophy');
  });
});

describe('aspetto del partner', () => {
  const lookOf = () => get().partner?.state.profile;

  it("si sceglie al primo avvio, con l'anteprima, e vale solo per lui", async () => {
    const owner = get().state.profile;
    addGiulia();
    navigate({ name: 'benvenuto', person: 'p2' }, { replace: true });
    render(<App />);
    await click('Avanti');
    await userEvent.type(screen.getByLabelText('Età di Giulia'), '34');
    await click('Avanti');
    await userEvent.click(screen.getByRole('radio', { name: 'Mela' }));
    await userEvent.click(screen.getByRole('radio', { name: 'Robusta' }));
    expect(lookOf()).toMatchObject({ shape: 'apple', build: 'sturdy' });
    expect(screen.getByRole('img', { name: "Anteprima dell'avatar" })).toHaveAttribute(
      'data-preview',
      expect.stringMatching(/\/apple\/sturdy$/),
    );
    expect(get().state.profile.shape).toBe(owner.shape);
    expect(get().state.profile.build).toBe(owner.build);
  });

  it('si cambia dalle impostazioni, in Allenarsi in due', async () => {
    const owner = get().state.profile;
    addGiulia();
    render(<SettingsScreen />);
    const section = screen.getByRole('region', { name: 'Allenarsi in due' });
    await userEvent.click(within(section).getByRole('radio', { name: 'Rettangolo' }));
    await userEvent.click(within(section).getByRole('radio', { name: 'Snella' }));
    expect(lookOf()).toMatchObject({ shape: 'rectangle', build: 'slim' });
    expect(get().state.profile.shape).toBe(owner.shape);
    expect(get().state.profile.build).toBe(owner.build);
  });
});
