import { describe, it, expect } from 'vitest';
import { backupSize, restoredText } from './BackupsPanel.jsx';

describe('backups panel words', () => {
  it('shows sizes people can read', () => {
    expect(backupSize(300)).toBe('1 KB');
    expect(backupSize(5 * 1024 * 1024)).toBe('5.0 MB');
    expect(backupSize(2.5 * 1024 ** 3)).toBe('2.5 GB');
  });
  it('says what came back and what to do next', () => {
    expect(restoredText({ people: 1, journalEntries: 1, photos: 12, dashboards: 0 }))
      .toBe('Restored 1 person, 1 journal entry, 12 photos, 0 dashboards.');
    expect(restoredText({ people: 3, journalEntries: 0, photos: 0, dashboards: 2, restartNeeded: true, signedOut: true }))
      .toMatch(/Restart Weather Scout.*sign in with an account from it\.$/);
  });
});
