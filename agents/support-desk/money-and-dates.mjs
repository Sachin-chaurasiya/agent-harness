// Two small things that are easy to get wrong: amounts of money and numbers of days.

// Amounts are whole cents everywhere in the code. In dollars, 0.1 + 0.2 is not exactly 0.3.
export const dollars = cents => `$${(cents / 100).toFixed(2)}`;

const DAY_MS = 24 * 60 * 60 * 1000;

// Dates are texts such as "2026-12-28". Without a time of day, a refund can't depend on the hour or
// on the time zone of the computer.
export const daysBetween = (earlier, later) => (Date.parse(later) - Date.parse(earlier)) / DAY_MS;

export function daysBefore(date, days) {
  const earlier = new Date(Date.parse(date) - days * DAY_MS);
  return earlier.toISOString().slice(0, 10);
}
