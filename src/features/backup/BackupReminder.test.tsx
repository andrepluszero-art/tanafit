import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useAppStore } from '@/store';

import { BackupReminder } from './BackupReminder';

const setLast = (lastBackupAt: number | null) =>
  useAppStore.setState((s) => ({ state: { ...s.state, lastBackupAt } }));

describe('BackupReminder', () => {
  it('asks for a backup when none was ever made', () => {
    setLast(null);
    render(<BackupReminder />);
    expect(screen.getByRole('button', { name: 'Save backup now' })).toBeInTheDocument();
  });

  it('stays quiet after a recent backup', () => {
    setLast(Date.now());
    const { container } = render(<BackupReminder />);
    expect(container).toBeEmptyDOMElement();
  });
});
