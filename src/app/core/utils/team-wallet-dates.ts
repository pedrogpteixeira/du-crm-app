import type { TeamWalletMovementQuery } from '../models/team-wallet.model';

const lisbonOffset = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Lisbon',
  timeZoneName: 'longOffset',
});

function parseCalendarDay(day: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) {
    throw new RangeError('Data inválida. Utilize AAAA-MM-DD.');
  }
  const date = new Date(`${day}T00:00:00.000Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== day) {
    throw new RangeError('Data inválida.');
  }
  return date;
}

function offsetAt(instant: number): number {
  const offset = lisbonOffset.formatToParts(instant).find(part => part.type === 'timeZoneName')?.value;
  if (offset === 'GMT') return 0;
  const match = /^GMT([+-])(\d{2}):(\d{2})$/.exec(offset ?? '');
  if (!match) throw new RangeError('Não foi possível determinar o fuso horário de Lisboa.');
  return (match[1] === '-' ? -1 : 1) * (Number(match[2]) * 60 + Number(match[3])) * 60_000;
}

/** Lisbon local midnight represented as an ISO UTC instant, independent of browser timezone. */
function lisbonMidnight(day: Date): string {
  const wallTime = day.getTime();
  let instant = wallTime;
  for (let i = 0; i < 4; i++) {
    const next = wallTime - offsetAt(instant);
    if (next === instant) return new Date(instant).toISOString();
    instant = next;
  }
  throw new RangeError('Não foi possível determinar o início do dia em Lisboa.');
}

/**
 * Both UI dates are inclusive calendar days in Lisbon. The API's upper bound
 * is exclusive: midnight of the following local day (not a fixed 24h duration).
 * Empty inputs omit that bound.
 */
export function teamWalletDateRange(
  fromDay?: string | null,
  toDay?: string | null,
): Pick<TeamWalletMovementQuery, 'from' | 'to'> {
  const from = fromDay ? parseCalendarDay(fromDay) : undefined;
  const to = toDay ? parseCalendarDay(toDay) : undefined;
  if (from && to && from.getTime() > to.getTime()) {
    throw new RangeError('A data inicial não pode ser posterior à data final.');
  }
  const range: Pick<TeamWalletMovementQuery, 'from' | 'to'> = {};
  if (from) range.from = lisbonMidnight(from);
  if (to) {
    to.setUTCDate(to.getUTCDate() + 1);
    range.to = lisbonMidnight(to);
  }
  return range;
}
