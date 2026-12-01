import { describe, expect, it } from 'vitest';

import { createSampleSnapshot } from '../../defaults';
import { markShared, setSocial } from '../social';

const base = createSampleSnapshot('2026-12-01');

describe('setSocial', () => {
  it('changes name and mode', () => {
    const { state } = setSocial(base, { displayName: 'Anna', shareMode: 'chat' });
    expect(state?.social).toMatchObject({ displayName: 'Anna', shareMode: 'chat' });
  });

  it('accepts only Signal links and can clear the link', () => {
    const ok = setSocial(base, { chatLink: 'https://signal.me/#p/+390000000000' });
    expect(ok.state?.social.chatLink).toBe('https://signal.me/#p/+390000000000');
    expect(setSocial(base, { chatLink: 'https://example.com/' })).toEqual({});
    const cleared = setSocial({ ...base, state: ok.state! }, { chatLink: null });
    expect(cleared.state?.social.chatLink).toBeNull();
  });
});

describe('markShared', () => {
  it('remembers the last five variants per kind', () => {
    let s = base;
    for (const i of [1, 2, 3, 4, 5, 6]) s = { ...s, ...markShared(s, 'start', i) };
    expect(s.state.social.recent.start).toEqual([2, 3, 4, 5, 6]);
  });

  it('records the week of a weekly summary only when given', () => {
    const weekly = markShared(base, 'weeklyMid', 0, '2026-11-30');
    expect(weekly.state?.social.lastWeeklyFor).toBe('2026-11-30');
    expect(markShared(base, 'start', 0).state?.social.lastWeeklyFor).toBeNull();
  });
});
