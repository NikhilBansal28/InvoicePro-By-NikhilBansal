/**
 * Calendar dates as ISO strings ("2026-11-28"). Arithmetic is done in UTC so a
 * date never shifts by a day with the user's time zone or daylight saving.
 */

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY = 86400000;

function toUtc(iso) {
  const m = ISO.exec(String(iso));
  if (!m) return NaN;
  const [year, month, day] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const time = Date.UTC(year, month - 1, day);
  const date = new Date(time);
  // Reject dates that roll over, such as 2026-02-30.
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? time : NaN;
}

export const isValidDate = (iso) => !Number.isNaN(toUtc(iso));

/** The local calendar date of `now`, as an ISO string. */
export function todayISO(now = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function addDays(iso, days) {
  const time = toUtc(iso);
  if (Number.isNaN(time)) throw new RangeError(`Invalid date: ${iso}`);
  return new Date(time + days * DAY).toISOString().slice(0, 10);
}

/** Whole days from `from` to `to`; negative when `to` is earlier. */
export function daysBetween(from, to) {
  const a = toUtc(from);
  const b = toUtc(to);
  if (Number.isNaN(a) || Number.isNaN(b)) throw new RangeError('Invalid date');
  return Math.round((b - a) / DAY);
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2026-11-28" -> "28 Nov 2026". Returns an empty string for an invalid date. */
export function formatDate(iso) {
  if (Number.isNaN(toUtc(iso))) return '';
  return `${iso.slice(8, 10)} ${MONTHS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;
}
