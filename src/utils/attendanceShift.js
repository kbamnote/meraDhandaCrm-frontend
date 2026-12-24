/**
 * The attendance record a punch made now belongs to. The same rule as the
 * server's: the shop's own day, except that a shift still running after
 * midnight stays on the day it began, until 6 AM.
 */
const OFFSET_MS = 330 * 60000;
export const shopDate = (at = Date.now()) => new Date(at + OFFSET_MS).toISOString().slice(0, 10);

export function currentShift(records, at = Date.now()) {
  const today = shopDate(at);
  const own = (records || []).find((r) => r.date === today);
  if (own && own.checkIn) return own;
  const before = shopDate(at - 86400000);
  const last = (records || []).find((r) => r.date === before && r.checkIn && !r.checkOut);
  const earlyHours = new Date(at + OFFSET_MS).getUTCHours() < 6;
  return last && earlyHours && at - last.checkIn <= 18 * 3600000 ? last : own;
}
