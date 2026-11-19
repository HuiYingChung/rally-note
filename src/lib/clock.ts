// Clock injection — use reference clock for seed/tests, real clock for app use

const REFERENCE_CLOCK = new Date('2026-11-18T18:00:00.000Z'); // Nov 18 2026 noon America/Chicago (UTC-6)

let _useReferenceClock = false;

export function enableReferenceClock(): void {
  _useReferenceClock = true;
}

export function now(): Date {
  return _useReferenceClock ? new Date(REFERENCE_CLOCK) : new Date();
}

export function nowMs(): number {
  return now().getTime();
}

export const TIMEZONE = 'America/Chicago';

// Return YYYY-MM-DD in local time (America/Chicago) for a given Date
export function toLocalDate(d: Date, tz = TIMEZONE): string {
  return d.toLocaleDateString('en-CA', { timeZone: tz }); // en-CA gives YYYY-MM-DD
}

// Return HH:mm in local time
export function toLocalTime(d: Date, tz = TIMEZONE): string {
  return d.toLocaleTimeString('en-US', { timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: false });
}

export function todayLocal(tz = TIMEZONE): string {
  return toLocalDate(now(), tz);
}

// Compare lesson date+time vs current time
export function isPast(date: string, time: string, tz = TIMEZONE): boolean {
  const isoLocal = `${date}T${time}:00`;
  // Create a comparison by parsing local time and comparing
  const ref = now();
  const lessonMs = new Date(isoLocal).getTime();
  // Approximate: treat as UTC offset difference — for exact use Intl
  const offsetRef = getTimezoneOffsetMs(ref, tz);
  const lessonUTC = lessonMs - offsetRef;
  return lessonUTC < ref.getTime();
}

function getTimezoneOffsetMs(d: Date, tz: string): number {
  const utcStr = d.toLocaleString('en-US', { timeZone: 'UTC' });
  const tzStr = d.toLocaleString('en-US', { timeZone: tz });
  return new Date(utcStr).getTime() - new Date(tzStr).getTime();
}

export function formatDisplayDate(date: string): string {
  // date: YYYY-MM-DD → e.g. "Fri Nov 20, 2026"
  const [y, m, day] = date.split('-').map(Number);
  const d = new Date(y, m - 1, day);
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
}

export function formatDisplayTime(time: string): string {
  // time: HH:mm → e.g. "10:00 AM"
  const [h, min] = time.split(':').map(Number);
  const d = new Date(2000, 0, 1, h, min);
  return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });
}
