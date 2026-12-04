/**
 * Format an AKT order timestamp for display. The backend sends IST wall-clock strings (AKT-ORDTIME),
 * usually `DD-MM-YYYY HH:mm:ss`; parse them AS-WRITTEN so the shown time never shifts by timezone.
 * Falls back to native parsing for ISO-ish strings, and returns the input unchanged if unparseable.
 */
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatOrderDate(s: string, withTime = true): string {
  const t = (s ?? '').trim();
  if (!t) return '';
  const m = t.match(/^(\d{1,2})-(\d{1,2})-(\d{4})(?:[ T](\d{1,2}):(\d{2}))?/);
  if (m) {
    const [, dd, mm, yyyy, hh, mi] = m;
    const mon = MONTHS[Number(mm) - 1] ?? mm;
    let out = `${Number(dd)} ${mon} ${yyyy}`;
    if (withTime && hh != null) out += `, ${hh.padStart(2, '0')}:${mi}`;
    return out;
  }
  const d = new Date(t.replace(' ', 'T'));
  if (!Number.isNaN(d.getTime())) return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  return t;
}
