import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { i18n } from '@/i18n';
import {
  actions,
  addPartner,
  createBackup,
  deactivatePartner,
  derivePlan,
  useAppStore,
} from '@/store';
import { TEST_TODAY } from '@/test/setup';

import { EditPlanScreen } from './EditPlanScreen';
import { ProfileScreen } from './ProfileScreen';
import { SettingsScreen } from './SettingsScreen';

const state = () => useAppStore.getState().state;
const section = (name: string) => screen.getByRole('region', { name });

describe('SettingsScreen: reduced', () => {
  it('has only workout, appearance, data and information', () => {
    render(<SettingsScreen />);
    for (const name of ['Workout', 'Appearance', 'Backup', 'Info and credits'])
      expect(section(name)).toBeInTheDocument();
    for (const name of ['About you', 'Calendar', 'Home equipment', 'Training together'])
      expect(screen.queryByRole('region', { name })).toBeNull();
  });
});

describe('ProfileScreen', () => {
  it('has the profile, load scale and Signal link, then the couple card', () => {
    render(<ProfileScreen />);
    expect(screen.getByRole('link', { name: /Plan/ })).toHaveAttribute('href', '#/plan');
    expect(section('About you')).toBeInTheDocument();
    expect(section('Overall load')).toBeInTheDocument();
    expect(section('Messages for the den')).toBeInTheDocument();
    expect(section('Training together')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add a partner' })).toBeVisible();
  });
});

describe('SettingsScreen: profile', () => {
  it('shows the sample profile', () => {
    useAppStore.setState((s) => ({
      state: { ...s.state, profile: { ...s.state.profile, age: null } },
    }));
    render(<ProfileScreen />);
    const profile = section('About you');
    expect(within(profile).getByLabelText('Age')).toHaveValue('');
    expect(within(profile).getByLabelText('Height, cm')).toHaveValue('178');
    expect(within(profile).getByLabelText('Current weight, kg')).toHaveValue('80');
    expect(within(profile).getByRole('radio', { name: 'Male' })).toBeChecked();
    expect(within(profile).getByRole('radio', { name: 'Muscle gain' })).toBeChecked();
  });

  it('commits a number when the field is left and ends the sample mode', async () => {
    useAppStore.setState((s) => ({
      state: { ...s.state, profile: { ...s.state.profile, age: null } },
    }));
    render(<ProfileScreen />);
    const age = screen.getByLabelText('Age');
    await userEvent.clear(age);
    await userEvent.type(age, '41');
    expect(state().profile.age).toBeNull(); // not yet committed
    await userEvent.tab();
    expect(state().profile.age).toBe(41);
    expect(state().setupDone).toBe(true);
  });

  it('accepts a decimal comma and commits on Enter', async () => {
    render(<ProfileScreen />);
    const weight = screen.getByLabelText('Current weight, kg');
    await userEvent.clear(weight);
    await userEvent.type(weight, '79,4{Enter}');
    expect(state().bodyWeights).toEqual([{ date: '2026-10-14', kg: 79.4 }]);
  });

  it('clamps out-of-range numbers and drops text that is not a number', async () => {
    render(<ProfileScreen />);
    const age = screen.getByLabelText('Age');
    await userEvent.clear(age);
    await userEvent.type(age, '7{Enter}');
    expect(state().profile.age).toBe(10);

    await userEvent.clear(age);
    await userEvent.type(age, 'old');
    await userEvent.tab();
    expect(state().profile.age).toBe(10);
    expect(age).toHaveValue('10');
  });

  it('discards an edit on Escape', async () => {
    render(<ProfileScreen />);
    const height = screen.getByLabelText('Height, cm');
    await userEvent.clear(height);
    await userEvent.type(height, '190{Escape}');
    expect(height).toHaveValue('178');
    expect(state().profile.heightCm).toBe(178);
  });

  it('changes sex and goal', async () => {
    render(<ProfileScreen />);
    await userEvent.click(screen.getByRole('radio', { name: 'Female' }));
    await userEvent.click(screen.getByRole('radio', { name: 'Strength' }));
    expect(state().profile).toMatchObject({ sex: 'female', goal: 'strength' });
  });
});

describe('SettingsScreen: avatar look', () => {
  it('shows the default look of the sex, and the preview follows the choice', async () => {
    render(<ProfileScreen />);
    const profile = section('About you');
    expect(state().profile.shape).toBeUndefined();
    const preview = () => within(profile).getByRole('img', { name: 'Avatar preview' });
    expect(preview()).toHaveAttribute('data-preview', 'male/default/default');
    expect(within(profile).getByRole('radio', { name: 'Inverted triangle' })).toBeChecked();
    expect(within(profile).getByRole('radio', { name: 'Athletic' })).toBeChecked();
    expect(within(profile).getByText('Shoulders wider than the hips')).toBeVisible();

    await userEvent.click(within(profile).getByRole('radio', { name: 'Pear' }));
    await userEvent.click(within(profile).getByRole('radio', { name: 'Sturdy' }));
    expect(state().profile).toMatchObject({ shape: 'pear', build: 'sturdy' });
    expect(preview()).toHaveAttribute('data-preview', 'male/pear/sturdy');
    expect(within(profile).getByText('Hips and thighs wider than the shoulders')).toBeVisible();

    // The default of the other sex applies until a shape is chosen.
    await userEvent.click(within(profile).getByRole('radio', { name: 'Female' }));
    expect(preview()).toHaveAttribute('data-preview', 'female/pear/sturdy');
  });

  it('shows the hourglass for a woman who never chose', async () => {
    render(<ProfileScreen />);
    const profile = section('About you');
    await userEvent.click(within(profile).getByRole('radio', { name: 'Female' }));
    expect(within(profile).getByRole('radio', { name: 'Hourglass' })).toBeChecked();
  });
});

describe('SettingsScreen: changing sex after the test', () => {
  it('recomputes the levels from the saved test, for the next day on', async () => {
    // 10 push-ups on the floor: level 1 for a man, level 2 for a woman.
    useAppStore.setState((s) => ({
      state: {
        ...s.state,
        fitnessTest: {
          date: '2026-10-01',
          push: { variant: 'floor', reps: 10 },
          chairStand: null,
          bridge: null,
          plank: null,
        },
        profile: {
          ...s.state.profile,
          sex: 'male',
          age: 30,
          levels: { ...s.state.profile.levels, push: 1 },
        },
      },
    }));
    render(<ProfileScreen />);
    const levels = within(section('About you')).getByRole('region', { name: 'Level by zone' });
    expect(within(levels).getByText(/^Push: Beginner$/)).toBeVisible();
    await userEvent.click(screen.getByRole('radio', { name: 'Female' }));
    expect(within(levels).getByText(/^Push: Intermediate$/)).toBeVisible();
    expect(state().profile.levelHistory).toHaveLength(1);
    expect(state().profile.levels.push).toBe(1); // today's levels are not rewritten
  });
});

describe('SettingsScreen: overall load', () => {
  it('nudges the scale and resets it to 100 %', async () => {
    render(<ProfileScreen />);
    const load = section('Overall load');
    expect(within(load).getByRole('status')).toHaveTextContent('100%');

    await userEvent.click(within(load).getByRole('button', { name: '−10%' }));
    await userEvent.click(within(load).getByRole('button', { name: '−5%' }));
    expect(state().loadScale).toBe(0.85);
    expect(within(load).getByRole('status')).toHaveTextContent('85%');
    expect(within(load).getByRole('slider')).toHaveValue('85');

    await userEvent.click(within(load).getByRole('button', { name: '+5%' }));
    expect(state().loadScale).toBe(0.9);

    await userEvent.click(within(load).getByRole('button', { name: '100%' }));
    expect(state().loadScale).toBe(1);
    expect(within(load).getByRole('button', { name: '100%' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });
});

describe('SettingsScreen: muscles to favor', () => {
  it('allows three groups and disables the others, then updates the volume', async () => {
    render(<EditPlanScreen />);
    const schedule = section('Calendar');
    expect(state().focus).toEqual([]);
    const before = derivePlan(state()).volume.chest ?? 0;
    for (const name of ['Chest', 'Back', 'Abs'])
      await userEvent.click(within(schedule).getByRole('checkbox', { name }));
    expect(state().focus).toEqual(['chest', 'back', 'abs']);
    expect(within(schedule).getByRole('checkbox', { name: 'Legs' })).toBeDisabled();
    expect(within(schedule).getByRole('checkbox', { name: 'Chest' })).toBeEnabled();
    expect(derivePlan(state()).volume.chest ?? 0).toBeGreaterThan(before);
  });

  it('is hidden with a personal plan', async () => {
    render(<EditPlanScreen />);
    await userEvent.click(screen.getByRole('radio', { name: 'I make my own' }));
    expect(within(section('Calendar')).queryByRole('checkbox', { name: 'Chest' })).toBeNull();
  });
});

describe('SettingsScreen: schedule', () => {
  it('toggles training days', async () => {
    render(<EditPlanScreen />);
    const schedule = section('Calendar');
    expect(within(schedule).getByText(/3 days per week/)).toBeInTheDocument();
    expect(within(schedule).getByRole('checkbox', { name: 'Mon' })).toBeChecked();

    await userEvent.click(within(schedule).getByRole('checkbox', { name: 'Tue' }));
    await userEvent.click(within(schedule).getByRole('checkbox', { name: 'Fri' }));
    expect(state().schedule.days).toEqual([0, 1, 2]);
    expect(within(schedule).getByText(/3 days per week/)).toBeInTheDocument();
  });

  it('changes the plan length, deload and start without ending the sample mode', async () => {
    render(<EditPlanScreen />);
    await userEvent.click(screen.getByRole('radio', { name: '8 weeks' }));
    await userEvent.click(screen.getByRole('radio', { name: 'No light week' }));
    fireEvent.change(screen.getByLabelText('Plan start'), { target: { value: '2026-11-02' } });

    expect(state().schedule).toMatchObject({ weeks: 8, deload: false, start: '2026-11-02' });
    expect(state().setupDone).toBe(false);
  });
});

describe('SettingsScreen: equipment', () => {
  it('shows the configuration of owned equipment only', () => {
    render(<EditPlanScreen />);
    expect(screen.getByLabelText(/Dumbbells: available weights/)).toHaveValue(
      '2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24',
    );
    expect(screen.queryByLabelText(/Kettlebells: available weights/)).not.toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Barbell' })).not.toBeInTheDocument();
  });

  it('explains how the plan changed after adding equipment', async () => {
    render(<EditPlanScreen />);
    const equipment = section('Equipment at home');
    await userEvent.click(within(equipment).getByRole('checkbox', { name: 'Barbell' }));

    expect(state().equipment.bb).toBe(true);
    const summary = within(equipment).getByRole('status');
    expect(summary).toHaveTextContent('Added: barbell.');
    expect(summary).toHaveTextContent('The plan was rebuilt.');
    expect(summary).toHaveTextContent(/New exercises: .*“Barbell Deadlift”/);
    expect(summary).toHaveTextContent(/No longer in the plan: /);
    expect(summary).toHaveTextContent('Weights were recalculated.');

    const bar = within(equipment).getByRole('group', { name: 'Barbell' });
    expect(within(bar).getByLabelText('Bar, kg')).toHaveValue('20');
  });

  it('says so when a change does not affect the plan', async () => {
    render(<EditPlanScreen />);
    const equipment = section('Equipment at home');
    await userEvent.click(within(equipment).getByRole('checkbox', { name: 'Medicine ball' }));
    expect(within(equipment).getByRole('status')).toHaveTextContent(
      'Added: medicine ball. The exercises in the plan did not change: what is already there fits better',
    );

    await userEvent.click(within(equipment).getByRole('checkbox', { name: 'Medicine ball' }));
    expect(within(equipment).getByRole('status')).toHaveTextContent(
      'Removed: medicine ball. The exercises in the plan did not change.',
    );
  });

  it('parses the typed dumbbell list', async () => {
    render(<EditPlanScreen />);
    const list = screen.getByLabelText(/Dumbbells: available weights/);
    await userEvent.clear(list);
    await userEvent.type(list, '10 2.5 5, 7.5{Enter}');
    expect(state().equipmentConfig.db).toEqual([2.5, 5, 7.5, 10]);
    expect(list).toHaveValue('2.5, 5, 7.5, 10');
  });

  it('edits the barbell configuration', async () => {
    render(<EditPlanScreen />);
    await userEvent.click(screen.getByRole('checkbox', { name: 'Barbell' }));
    const max = within(screen.getByRole('group', { name: 'Barbell' })).getByLabelText(
      'Maximum, kg',
    );
    await userEvent.clear(max);
    await userEvent.type(max, '140{Enter}');
    expect(state().equipmentConfig.bb).toEqual({ bar: 20, step: 2.5, max: 140 });
  });
});

describe('SettingsScreen: Italian', () => {
  it('uses decimal commas and semicolons in lists', async () => {
    await i18n.changeLanguage('it');
    render(<EditPlanScreen />);
    const list = screen.getByLabelText(/Manubri: pesi disponibili/);
    await userEvent.clear(list);
    await userEvent.type(list, '2,5; 5; 7,5{Enter}');
    expect(state().equipmentConfig.db).toEqual([2.5, 5, 7.5]);
    expect(list).toHaveValue('2,5; 5; 7,5');
    expect(screen.getByText(/3 giorni a settimana/)).toBeInTheDocument();
  });
});

describe('SettingsScreen: excluded exercises', () => {
  it('is hidden while nothing is excluded', () => {
    render(<EditPlanScreen />);
    expect(screen.queryByRole('region', { name: 'Excluded exercises' })).not.toBeInTheDocument();
  });

  it('lists excluded exercises and restores them', async () => {
    actions.excludeExercise('Plank');
    actions.excludeExercise('Goblet_Squat');
    render(<EditPlanScreen />);
    const excluded = section('Excluded exercises');
    expect(within(excluded).getAllByRole('button')).toHaveLength(2);

    await userEvent.click(within(excluded).getByRole('button', { name: 'Restore Plank' }));
    expect(state().excluded).toEqual({ Goblet_Squat: true });
  });
});

describe('SettingsScreen: backup', () => {
  const backupFile = (content: unknown) =>
    new File([typeof content === 'string' ? content : JSON.stringify(content)], 'backup.json', {
      type: 'application/json',
    });

  it('saves a backup file named after today', async () => {
    const clicks: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      clicks.push(this.download);
    });
    URL.createObjectURL = vi.fn(() => 'blob:backup');
    URL.revokeObjectURL = vi.fn();

    render(<SettingsScreen />);
    await userEvent.click(screen.getByRole('button', { name: 'Save a backup file' }));
    expect(await screen.findByText('Backup saved.')).toBeInTheDocument();
    expect(clicks).toEqual(['tanafit-backup-2026-10-14.json']);
  });

  it('previews a backup and restores it only after confirmation', async () => {
    actions.setProfile({ age: 44 });
    actions.toggleSessionDone('2026-10-19');
    const backup = await createBackup();
    actions.setProfile({ age: 20 });

    render(<SettingsScreen />);
    await userEvent.upload(screen.getByLabelText('Load from a file'), backupFile(backup));
    const preview = await screen.findByRole('alert');
    expect(preview).toHaveTextContent('Restore the backup from Wed, Oct 14, 2026?');
    expect(preview).toHaveTextContent('1 finished session, 1 measurement and 0 photos');
    expect(state().profile.age).toBe(20);

    await userEvent.click(within(preview).getByRole('button', { name: 'Yes, restore' }));
    expect(await screen.findByText('Your data was restored.')).toBeInTheDocument();
    expect(state().profile.age).toBe(44);
  });

  it('warns that a backup without a partner deletes the partner on the phone', async () => {
    const backup = await createBackup();
    addPartner('Giulia', TEST_TODAY);
    render(<SettingsScreen />);
    await userEvent.upload(screen.getByLabelText('Load from a file'), backupFile(backup));
    const preview = await screen.findByRole('alert');
    expect(preview).toHaveTextContent("Giulia's data on this phone will be deleted.");
  });

  it('warns the same way for a partner who was removed with their data kept', async () => {
    const backup = await createBackup();
    addPartner('Giulia', TEST_TODAY);
    deactivatePartner();
    render(<SettingsScreen />);
    await userEvent.upload(screen.getByLabelText('Load from a file'), backupFile(backup));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      "Giulia's data on this phone will be deleted.",
    );
  });

  it('says nothing about a partner when there is none on the phone or the backup has one', async () => {
    const without = await createBackup();
    const { unmount } = render(<SettingsScreen />);
    await userEvent.upload(screen.getByLabelText('Load from a file'), backupFile(without));
    expect(await screen.findByRole('alert')).not.toHaveTextContent(/will be deleted/);
    unmount();

    addPartner('Giulia', TEST_TODAY);
    const withPartner = await createBackup();
    render(<SettingsScreen />);
    await userEvent.upload(screen.getByLabelText('Load from a file'), backupFile(withPartner));
    expect(await screen.findByRole('alert')).not.toHaveTextContent(/will be deleted/);
  });

  it('can cancel the restore', async () => {
    const backup = await createBackup();
    actions.setProfile({ age: 20 });
    render(<SettingsScreen />);
    await userEvent.upload(screen.getByLabelText('Load from a file'), backupFile(backup));
    await userEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
    expect(screen.queryByText(/Restore the backup from/)).not.toBeInTheDocument();
    expect(state().profile.age).toBe(20);
  });

  it('rejects files that are not backups', async () => {
    render(<SettingsScreen />);
    await userEvent.upload(screen.getByLabelText('Load from a file'), backupFile('not json'));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This is not a TanaFit backup file.',
    );
  });

  it('rejects a backup of the earlier prototype', async () => {
    render(<SettingsScreen />);
    const prototype = { app: 'home-trainer', state: { profile: { age: 51 }, sched: {} } };
    await userEvent.upload(screen.getByLabelText('Load from a file'), backupFile(prototype));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This is not a TanaFit backup file.',
    );
  });
});

describe('SettingsScreen: reset', () => {
  it('has nothing to reset on a fresh profile', () => {
    render(<SettingsScreen />);
    expect(
      screen.getByRole('button', { name: 'Restore the automatic calculation' }),
    ).toBeDisabled();
  });

  it('resets edits, replacements and the load scale after a confirmation', async () => {
    actions.editPrescription('Goblet_Squat', '2026-10-19', { weight: 20, reps: 10 });
    actions.swapExercise('FA|1', 'Pushups');
    actions.setLoadScale(0.8);
    actions.toggleSessionDone('2026-10-19');
    render(<SettingsScreen />);
    const reset = section('Reset');
    expect(reset).toHaveTextContent('Edited sessions: 1. Replaced exercises: 1.');
    expect(reset).toHaveTextContent('Finished sessions: 1.');

    await userEvent.click(
      within(reset).getByRole('button', { name: 'Restore the automatic calculation' }),
    );
    await userEvent.click(within(reset).getByRole('button', { name: 'Yes, reset' }));

    expect(state()).toMatchObject({ overrides: {}, swaps: {}, carried: {}, loadScale: 1 });
    expect(state().done).toEqual({ '2026-10-19': true });
  });

  it('erases everything only after a confirmation', async () => {
    actions.setProfile({ age: 44 });
    render(<SettingsScreen />);
    const reset = section('Reset');
    await userEvent.click(within(reset).getByRole('button', { name: 'Erase all data' }));
    await userEvent.click(within(reset).getByRole('button', { name: 'Cancel' }));
    expect(state().profile.age).toBe(44);

    await userEvent.click(within(reset).getByRole('button', { name: 'Erase all data' }));
    await userEvent.click(within(reset).getByRole('button', { name: 'Yes, erase everything' }));
    await waitFor(() => expect(state().setupDone).toBe(false));
    expect(state().profile.age).toBeNull();
  });
});

describe('SettingsScreen: workout', () => {
  it('keeps the experimental keep-alive off until the user turns it on', async () => {
    render(<SettingsScreen />);
    const panel = section('Workout');
    expect(within(panel).getByRole('radio', { name: 'No' })).toBeChecked();
    await userEvent.click(within(panel).getByRole('radio', { name: 'Yes' }));
    expect(localStorage.getItem('tanafit.keepAlive')).toBe('on');
    await userEvent.click(within(panel).getByRole('radio', { name: 'No' }));
    expect(localStorage.getItem('tanafit.keepAlive')).toBeNull();
  });
});

describe('SettingsScreen: workout theme', () => {
  it('follows the app until the user picks dark, and remembers it', async () => {
    render(<SettingsScreen />);
    const panel = section('Workout');
    expect(within(panel).getByRole('radio', { name: 'Like the app' })).toBeChecked();
    await userEvent.click(within(panel).getByRole('radio', { name: 'Always dark' }));
    expect(localStorage.getItem('tanafit.workoutTheme')).toBe('dark');
    await userEvent.click(within(panel).getByRole('radio', { name: 'Like the app' }));
    expect(localStorage.getItem('tanafit.workoutTheme')).toBeNull();
  });
});

describe('SettingsScreen: workout voice', () => {
  it('lists the installed voices, best first, remembers the choice and plays a sample', async () => {
    const spoken: { text: string; voice: unknown }[] = [];
    const voices = [
      { lang: 'en-US', name: 'Grandpa', voiceURI: 'gp', localService: true },
      { lang: 'en-US', name: 'Samantha', voiceURI: 's', localService: true },
      { lang: 'en-US', name: 'Ava (Premium)', voiceURI: 'ap', localService: true },
    ];
    vi.stubGlobal(
      'SpeechSynthesisUtterance',
      class {
        voice: unknown = null;
        lang = '';
        constructor(public text: string) {}
      },
    );
    vi.stubGlobal('speechSynthesis', {
      cancel: vi.fn(),
      speak: (u: { text: string; voice: unknown }) => spoken.push(u),
      getVoices: () => voices,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });
    try {
      render(<SettingsScreen />);
      const panel = section('Workout');
      const picker = within(panel).getByRole('combobox', { name: 'Guide voice' });
      expect(picker).toHaveTextContent('Automatic (the best installed)');
      await userEvent.click(picker);
      expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual([
        'Automatic (the best installed)',
        'Ava (Premium)',
        'Samantha',
        'Grandpa',
      ]);
      await userEvent.click(screen.getByRole('option', { name: 'Samantha' }));
      expect(localStorage.getItem('tanafit.voice')).toBe('s');
      await userEvent.click(within(panel).getByRole('button', { name: 'Try' }));
      expect(spoken.at(-1)).toMatchObject({ voice: voices[1] });
    } finally {
      vi.unstubAllGlobals();
      localStorage.removeItem('tanafit.voice');
    }
  });
});

describe('SettingsScreen: Signal link', () => {
  it('saves the link as soon as it is pasted, also with the sentence Signal puts around it', async () => {
    render(<ProfileScreen />);
    const panel = section('Messages for the den');
    await userEvent.click(within(panel).getByRole('radio', { name: 'Favourite chat' }));
    const field = within(panel).getByLabelText('Signal chat link');
    fireEvent.change(field, {
      target: { value: 'Unisciti al gruppo su Signal: https://signal.group/#CjQKIabc' },
    });
    expect(state().social.chatLink).toBe('https://signal.group/#CjQKIabc');
    expect(field).toHaveValue('https://signal.group/#CjQKIabc');
    fireEvent.change(field, { target: { value: '' } });
    expect(state().social.chatLink).toBeNull();
  });
});
