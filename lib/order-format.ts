/**
 * Format an AKT order timestamp for display. The backend sends IST wall-clock strings (AKT-ORDTIME),
 * usually `DD-MM-YYYY HH:mm:ss`; parse them AS-WRITTEN so the shown time never shifts by timezone.
 * Falls back to native parsing for ISO-ish strings, and returns the input unchanged if unparseable.
 */
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MON_INDEX: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };

export function formatOrderDate(s: string, withTime = true): string {
  const t = (s ?? '').trim();
  if (!t) return '';
  // The backend sends either `DD-Mon-YYYY` (e.g. 03-Dec-2026) or `DD-MM-YYYY`, with an optional time.
  const m = t.match(/^(\d{1,2})-([A-Za-z]{3,}|\d{1,2})-(\d{4})(?:[ T](\d{1,2}):(\d{2}))?/);
  if (m) {
    const [, dd, mmRaw, yyyy, hh, mi] = m;
    const monNum = /^\d+$/.test(mmRaw) ? Number(mmRaw) : MON_INDEX[mmRaw.slice(0, 3).toLowerCase()];
    const mon = monNum >= 1 && monNum <= 12 ? MONTHS[monNum - 1] : mmRaw;
    let out = `${Number(dd)} ${mon} ${yyyy}`;
    if (withTime && hh != null) out += `, ${hh.padStart(2, '0')}:${mi}`;
    return out;
  }
  const d = new Date(t.replace(' ', 'T'));
  if (!Number.isNaN(d.getTime())) return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  return t;
}
