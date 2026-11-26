import { DPDPError } from "./errors";

/** Anything that can be turned into a `Date`: a `Date`, an ISO string or epoch milliseconds. */
export type DateInput = Date | string | number;

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
/** India Standard Time is UTC+05:30 all year (no daylight saving). */
const IST_OFFSET_MS = 5.5 * HOUR_MS;

/** Parses a {@link DateInput}, throwing `DPDPError("INVALID_DATE")` if it is not a real date. */
export function toDate(input: DateInput, field = "date"): Date {
  const d = input instanceof Date ? new Date(input.getTime()) : new Date(input);
  if (Number.isNaN(d.getTime())) {
    throw new DPDPError("INVALID_DATE", `${field} is not a valid date: ${String(input)}`);
  }
  return d;
}

/** ISO 8601 string for a {@link DateInput}. */
export function toISO(input: DateInput, field?: string): string {
  return toDate(input, field).toISOString();
}

export function addHours(input: DateInput, hours: number): Date {
  return new Date(toDate(input).getTime() + hours * HOUR_MS);
}

export function addDays(input: DateInput, days: number): Date {
  return new Date(toDate(input).getTime() + days * DAY_MS);
}

/**
 * Adds calendar years in IST. 29 February plus one year becomes 28 February,
 * not 1 March.
 */
export function addYears(input: DateInput, years: number): Date {
  const ist = new Date(toDate(input).getTime() + IST_OFFSET_MS);
  const month = ist.getUTCMonth();
  ist.setUTCFullYear(ist.getUTCFullYear() + years);
  if (ist.getUTCMonth() !== month) ist.setUTCDate(0);
  return new Date(ist.getTime() - IST_OFFSET_MS);
}

/** Year, month (1-12) and day of a moment as seen on a calendar in India. */
export function istDateParts(input: DateInput): { year: number; month: number; day: number } {
  const ist = new Date(toDate(input).getTime() + IST_OFFSET_MS);
  return { year: ist.getUTCFullYear(), month: ist.getUTCMonth() + 1, day: ist.getUTCDate() };
}
