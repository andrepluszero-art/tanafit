import { describe, expect, it } from 'vitest';

import { buildIcs } from '../ics';

const event = {
  uid: 'abc@tanafit',
  title: 'Allenamento: gambe, core',
  start: new Date(2026, 11, 2, 18, 30),
  minutes: 50,
  alarmMinutesBefore: 30,
  now: new Date(2026, 11, 1, 9, 0),
};

const stamp = (ics: string, key: string) => {
  const m = /(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z/.exec(
    ics.split('\r\n').find((l) => l.startsWith(`${key}:`)) ?? '',
  );
  return Date.UTC(+m![1]!, +m![2]! - 1, +m![3]!, +m![4]!, +m![5]!, +m![6]!);
};

describe('buildIcs', () => {
  const ics = buildIcs(event);

  it('describes one event of the right length in UTC', () => {
    expect(ics).toContain('BEGIN:VEVENT');
    expect(ics).toContain('END:VCALENDAR');
    expect(stamp(ics, 'DTSTART')).toBe(event.start.getTime());
    expect(stamp(ics, 'DTEND') - stamp(ics, 'DTSTART')).toBe(50 * 60_000);
  });

  it('adds the reminder', () => {
    expect(ics).toContain('TRIGGER:-PT30M');
  });

  it('ends every line with CRLF and never a bare LF', () => {
    expect(ics.endsWith('\r\n')).toBe(true);
    expect(ics.replace(/\r\n/g, '')).not.toMatch(/[\r\n]/);
  });

  it('escapes commas, semicolons and new lines in the text', () => {
    expect(ics).toContain('SUMMARY:Allenamento: gambe\\, core');
    expect(buildIcs({ ...event, title: 'a;b\nc' })).toContain('SUMMARY:a\\;b\\nc');
  });
});
