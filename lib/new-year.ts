/** New Year holiday 2027: closed on 1 January only. The strip shows from 31 December to the end of 1 January, India time. */
export const NEW_YEAR_START = Date.parse('2026-12-31T00:00:00+05:30');
export const NEW_YEAR_END = Date.parse('2027-01-02T00:00:00+05:30');

export const NEW_YEAR_MESSAGES = [
  ['Closed on 1 January for New Year', 'Friday only, our team is on holiday'],
  ['You can still order online', 'The website and app stay open all day'],
  ['Open again Saturday, 2 January', 'Holiday orders ship from this day'],
] as const;

/**
 * Runs in <head>, before the first paint. Pages are cached, so the HTML can neither know the time nor the
 * phone: this marks <html>, and globals.css hides the strip outside its days and the Android app card on
 * iPhone and iPad, without the page moving.
 */
export const PAGE_MARKS = `(function(){var h=document.documentElement,n=navigator;var t=Date.now();if(t<${NEW_YEAR_START}||t>=${NEW_YEAR_END})h.setAttribute('data-ny-off','');if(/iPhone|iPad|iPod/.test(n.userAgent)||(n.platform==='MacIntel'&&n.maxTouchPoints>1))h.setAttribute('data-ios','')})()`;
