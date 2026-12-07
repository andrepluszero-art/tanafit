import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';

import { App } from '@/App';
import { i18n } from '@/i18n';
import { navigate } from '@/lib/router';
import { addPartner, applyPatchFor, deactivatePartner, useAppStore } from '@/store';
import { TEST_TODAY } from '@/test/setup';

import { EditPlanScreen } from './EditPlanScreen';
import { PartnerScreen } from './PartnerScreen';
import { ProfileScreen } from './ProfileScreen';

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
    render(<ProfileScreen />);
    const section = screen.getByRole('region', { name: 'Allenarsi in due' });
    expect(within(section).getByText(/Un'altra persona si allena con te/)).toBeVisible();
    expect(within(section).getByRole('button', { name: 'Aggiungi partner' })).toBeVisible();
    expect(within(section).queryByRole('button', { name: 'Rimuovi partner' })).toBeNull();
    expect(screen.queryByText('Giorni in coppia')).toBeNull();
  });

  it('chiede il nome, poi apre il primo avvio del partner', async () => {
    render(<ProfileScreen />);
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
    render(<ProfileScreen />);
    await click('Aggiungi partner');
    await click('Annulla');
    expect(screen.getByRole('button', { name: 'Aggiungi partner' })).toBeVisible();
    expect(get().state.partner).toBeFalsy();
  });
});

describe('Allenarsi in due: la scheda nel tuo profilo', () => {
  it('con il partner mostra nome, stato e il tasto per il suo profilo; niente giorni né rimozione', () => {
    addGiulia();
    render(<ProfileScreen />);
    const section = screen.getByRole('region', { name: 'Allenarsi in due' });
    expect(within(section).getByText('Giulia', { selector: 'span' })).toBeVisible();
    expect(within(section).getByText('G')).toBeVisible();
    expect(within(section).getByText('Primo avvio da finire')).toBeVisible();
    expect(within(section).getByRole('link', { name: 'Profilo di Giulia' })).toHaveAttribute(
      'href',
      '#/partner',
    );
    expect(within(section).queryByRole('button', { name: 'Rimuovi partner' })).toBeNull();
    expect(within(section).queryByRole('button', { name: 'Aggiungi partner' })).toBeNull();
  });

  it('partner rimosso con i dati tenuti: Riattiva, poi di nuovo il suo avatar', async () => {
    addGiulia();
    deactivatePartner();
    render(<ProfileScreen />);
    expect(screen.getByText(/I suoi dati sono ancora su questo telefono/)).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Aggiungi partner' })).toBeNull();
    await click('Riattiva Giulia');
    expect(get().state.partner).toMatchObject({ active: true });
    expect(screen.getByRole('link', { name: 'Profilo di Giulia' })).toBeVisible();
  });

  it('un partner rimosso con i dati tenuti si può anche cancellare', async () => {
    addGiulia();
    deactivatePartner();
    render(<ProfileScreen />);
    await click('Cancella i dati di Giulia');
    await userEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', {
        name: 'Sì, cancella i dati di Giulia',
      }),
    );
    expect(get().partner).toBeNull();
    expect(screen.getByRole('button', { name: 'Aggiungi partner' })).toBeVisible();
  });
});

describe('Allenarsi in due: partner attivo ma dati illeggibili', () => {
  const unreadable = () => {
    addGiulia();
    useAppStore.setState({ partner: null });
  };

  it('dice che i dati non si leggono e offre di rimuovere il partner', () => {
    unreadable();
    render(<ProfileScreen />);
    const section = screen.getByRole('region', { name: 'Allenarsi in due' });
    expect(within(section).getByRole('alert')).toHaveTextContent(/dati di Giulia non si riescono/);
    expect(within(section).getByRole('button', { name: 'Rimuovi partner' })).toBeVisible();
  });

  it('rimuove tenendo i dati', async () => {
    unreadable();
    render(<ProfileScreen />);
    await click('Rimuovi partner');
    await click('Rimuovi e tieni i dati');
    expect(get().state.partner).toMatchObject({ active: false });
  });

  it('cancella i dati solo dopo la conferma', async () => {
    unreadable();
    render(<ProfileScreen />);
    await click('Rimuovi partner');
    await click('Rimuovi e cancella i dati');
    expect(get().state.partner).toMatchObject({ active: true });
    await userEvent.click(
      within(screen.getByRole('dialog', { name: 'Cancellare i dati di Giulia?' })).getByRole(
        'button',
        { name: 'Sì, cancella i dati di Giulia' },
      ),
    );
    expect(get().state.partner).toBeUndefined();
    expect(screen.getByRole('button', { name: 'Aggiungi partner' })).toBeVisible();
  });
});

describe('Profilo del partner', () => {
  it('il link indietro porta al tuo profilo', () => {
    addGiulia();
    render(<PartnerScreen />);
    expect(screen.getByRole('link', { name: /Il tuo profilo/ })).toHaveAttribute(
      'href',
      '#/profilo',
    );
  });

  it('senza partner attivo torna al tuo profilo', async () => {
    navigate({ name: 'partner' }, { replace: true });
    render(<PartnerScreen />);
    await waitFor(() => expect(window.location.hash).toBe('#/profilo'));
  });

  it('il primo avvio da finire ha il tasto Continua', async () => {
    addGiulia();
    render(<PartnerScreen />);
    expect(screen.getByRole('heading', { name: 'Giulia', level: 1 })).toBeVisible();
    expect(screen.getByText(/Il primo avvio di Giulia non è finito/)).toBeVisible();
    await click('Continua il primo avvio');
    expect(window.location.hash).toBe('#/benvenuto?persona=p2');
  });

  it('cambia il nome del partner', async () => {
    addGiulia();
    render(<PartnerScreen />);
    const field = screen.getByLabelText('Nome del partner');
    await userEvent.clear(field);
    await userEvent.type(field, 'Giulietta');
    await userEvent.tab();
    expect(get().state.partner?.name).toBe('Giulietta');
    expect(get().partner?.state.name).toBe('Giulietta');
  });

  it('segnala un partner che ha risposto sì alle domande di sicurezza', async () => {
    addGiulia();
    applyPatchFor('p2', ({ state }) => ({
      state: {
        ...state,
        profile: { ...state.profile, age: 30 },
        safety: { flagged: true, date: TEST_TODAY },
      },
    }));
    render(<PartnerScreen />);
    expect(screen.getByRole('alert')).toHaveTextContent(/non si allena in coppia/);
    await click('Rifai le domande');
    expect(window.location.hash).toBe('#/benvenuto?step=safety&persona=p2');
  });

  it('con un partner pronto dice che può allenarsi in coppia', () => {
    addGiulia();
    applyPatchFor('p2', ({ state }) => ({
      state: {
        ...state,
        profile: { ...state.profile, age: 30 },
        safety: { flagged: false, date: TEST_TODAY },
        fitnessTest: { date: TEST_TODAY, results: {} } as never,
      },
    }));
    render(<PartnerScreen />);
    expect(screen.getByText(/Tutto a posto: Giulia può allenarsi in coppia/)).toBeVisible();
  });

  it('mostra i giorni in coppia e porta a Modifica piano; ricorda che progredisce solo in coppia', () => {
    addGiulia();
    render(<PartnerScreen />);
    expect(
      screen.getByText(/Giulia progredisce solo con le sessioni fatte in coppia/),
    ).toBeVisible();
    expect(screen.getByRole('link', { name: 'Modifica i giorni in coppia' })).toHaveAttribute(
      'href',
      '#/modifica',
    );
    expect(screen.queryByRole('switch')).toBeNull();
  });

  it('Rimuovi partner: tieni i dati; i giorni in coppia restano per Riattiva', async () => {
    addGiulia();
    const { setPairDays } = await import('@/store');
    setPairDays([0], [0, 2, 4]);
    render(<PartnerScreen />);
    await click('Rimuovi partner');
    await click('Rimuovi e tieni i dati');
    expect(get().state.partner).toMatchObject({ active: false, pairDays: [0] });
    expect(get().partner).not.toBeNull();
    cleanup();
    render(<ProfileScreen />);
    await click('Riattiva Giulia');
    expect(get().state.partner).toMatchObject({ active: true, pairDays: [0] });
  });

  it('Rimuovi partner: cancella anche i dati, dopo la conferma', async () => {
    addGiulia();
    render(<PartnerScreen />);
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
  });
});

describe('Giorni in coppia in Modifica piano', () => {
  it("senza partner non c'è nessun interruttore", () => {
    render(<EditPlanScreen />);
    expect(screen.queryByRole('switch')).toBeNull();
    expect(document.body.textContent).not.toMatch(/in coppia/i);
  });

  it('accanto ai giorni di chi ha il telefono, uno per giorno', async () => {
    addGiulia();
    render(<EditPlanScreen />);
    // The owner trains Monday, Wednesday and Friday.
    const switches = screen.getAllByRole('switch');
    expect(switches).toHaveLength(3);
    expect(screen.getByText(/Negli altri giorni ti alleni senza partner/)).toBeVisible();

    await userEvent.click(switches[0]!);
    expect(get().state.partner?.pairDays).toEqual([0]);
    expect(screen.getAllByRole('switch', { checked: true })).toHaveLength(1);
    await userEvent.click(switches[2]!);
    expect(get().state.partner?.pairDays).toEqual([0, 4]);
    await userEvent.click(switches[0]!);
    expect(get().state.partner?.pairDays).toEqual([4]);
  });

  it('un giorno tolto a chi ha il telefono esce anche dai giorni in coppia', async () => {
    addGiulia();
    const { actions } = await import('@/store');
    actions.toggleTrainingDay(0);
    actions.toggleTrainingDay(0);
    render(<EditPlanScreen />);
    await userEvent.click(screen.getAllByRole('switch')[0]!);
    expect(get().state.partner?.pairDays).toEqual([0]);
    actions.toggleTrainingDay(0);
    expect(get().state.partner?.pairDays).toEqual([]);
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
    await click('Torna al profilo del partner');
    expect(window.location.hash).toBe('#/partner');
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

  it('Annulla torna al profilo del partner e tiene il partner a metà, da continuare', async () => {
    await open();
    await click('Avanti');
    await userEvent.type(screen.getByLabelText('Età di Giulia'), '34');
    await click('Annulla');
    expect(window.location.hash).toBe('#/partner');
    expect(get().state.partner).toMatchObject({ name: 'Giulia', active: true });
    expect(state().profile.age).toBe(34);
  });

  it('senza partner attivo la strada del partner rimanda al tuo profilo', async () => {
    navigate({ name: 'benvenuto', person: 'p2' }, { replace: true });
    render(<App />);
    expect(await screen.findByText('Il tuo profilo')).toBeVisible();
    expect(window.location.hash).toBe('#/profilo');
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
  it('si modifica dal suo profilo e vale solo per lui', async () => {
    addGiulia();
    const owner = get().state.bodyWeights;
    render(<PartnerScreen />);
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

  it('si cambia dal suo profilo', async () => {
    const owner = get().state.profile.goal;
    addGiulia();
    render(<PartnerScreen />);
    const group = screen.getByRole('group', { name: 'Obiettivo di Giulia' });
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

  it('si cambia dal suo profilo', async () => {
    const owner = get().state.profile;
    addGiulia();
    render(<PartnerScreen />);
    await userEvent.click(screen.getByRole('radio', { name: 'Rettangolo' }));
    await userEvent.click(screen.getByRole('radio', { name: 'Snella' }));
    expect(lookOf()).toMatchObject({ shape: 'rectangle', build: 'slim' });
    expect(get().state.profile.shape).toBe(owner.shape);
    expect(get().state.profile.build).toBe(owner.build);
  });
});
