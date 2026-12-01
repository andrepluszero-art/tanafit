export type IcsEvent = {
  uid: string;
  title: string;
  start: Date;
  minutes: number;
  alarmMinutesBefore: number;
  now: Date;
};

/** `20261202T173000Z` */
const utc = (date: Date) => date.toISOString().replace(/[-:]|\.\d{3}/g, '');

/** Escapes the characters that have a meaning in iCalendar text. */
const text = (value: string) => value.replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, '\\n');

/** A calendar file with one event and a reminder. Lines end with CRLF, as the format requires. */
export function buildIcs(e: IcsEvent): string {
  const end = new Date(e.start.getTime() + e.minutes * 60_000);
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//TanaFit//IT',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${e.uid}`,
    `DTSTAMP:${utc(e.now)}`,
    `DTSTART:${utc(e.start)}`,
    `DTEND:${utc(end)}`,
    `SUMMARY:${text(e.title)}`,
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${text(e.title)}`,
    `TRIGGER:-PT${e.alarmMinutesBefore}M`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].join('\r\n');
}
