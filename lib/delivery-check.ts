import { bench, config } from './config';
import { resolvePincode } from './addresses-api';
import { legal } from './legal';

/**
 * "Do you deliver to my area?" on the product page. Asks the same courier endpoint as checkout, with only the
 * pin code and the weight. It never says "no" unless the couriers were really asked, and it never blocks buying.
 */
type BorzoZone = 'DELHI' | 'NCR';
export type DeliveryAnswer =
  | { result: 'yes'; city: string; days: string; borzo: BorzoZone | null }
  | { result: 'unknown-pincode' }
  | { result: 'none' };

/** Weight for the couriers: 0.5 kg when the product has none (as the old site does), in steps of 0.5 kg. */
export const courierWeight = (kg: number) => (kg > 0 ? Math.ceil(kg * 2 - 1e-9) / 2 : 0.5);

/** The courier's own number of days, counted from shipping. Anything else is left out, never a guess: a date
 *  could be before our packing time or a closed day is over, so it would promise more than we know. */
export function courierDays(etd: unknown): string {
  const n = /^(\d{1,2})(?:\s*-\s*(\d{1,2}))?(?:\s*days?)?$/i.exec(String(etd ?? '').trim());
  if (!n) return '';
  const [a, b] = [Number(n[1]), Number(n[2] ?? n[1])];
  if (a < 1 || b < a || b > 45) return '';
  return a === b ? `${a} ${a === 1 ? 'day' : 'days'}` : `${a} to ${b} days`;
}

/** Major holidays: Borzo does not deliver. Owner, 28 Dec 2026: "Borzo deliver all the days expct major holidays". */
const HOLIDAYS = ['2027-01-01'];

/**
 * What to say when Borzo is offered in Delhi NCR (owner, 28 Dec 2026). A time only for Delhi itself: ordered before
 * 12 the same day, "or max by tomorrow". 'available' = fast delivery without a time: the towns around Delhi, the
 * weekday we do not ship (Monday), and the day before a holiday, because both texts reach into tomorrow.
 */
export function borzoPromise(zone: BorzoZone, now: number): 'today' | 'tomorrow' | 'available' | null {
  const ist = new Date(now + 5.5 * 3_600_000); // read with the UTC getters: Indian wall clock
  const holiday = (d: Date) => HOLIDAYS.includes(d.toISOString().slice(0, 10));
  if (holiday(ist)) return null;
  const weShip = bench.dispatchDays.includes(['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][ist.getUTCDay()]!);
  if (zone !== 'DELHI' || !weShip || holiday(new Date(ist.getTime() + 24 * 3_600_000))) return 'available';
  return ist.getUTCHours() < 12 ? 'today' : 'tomorrow';
}

/** The exact name the backend uses, and the name customers see at checkout. */
const BORZO = 'Borzo Shipping Service';

/** Borzo gives no price without a phone number: ask with the shop's own public one, never the customer's. */
const SHOP_PHONE = legal.phone.replace(/\D/g, '').slice(-10);

async function askCouriers(pincode: string, kg: number, place: { city: string; state: string }): Promise<{ days: string; borzo: BorzoZone | null } | null> {
  const res = await fetch(`${config.apiBase}/api-show-courier-charges`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    // The endpoint refuses an empty address, so it gets the pin code's own city and state.
    body: new URLSearchParams({ total_weight: String(kg), delivery_postcode: pincode, address: [place.city, place.state].filter(Boolean).join(', ') || 'India', phone: SHOP_PHONE }).toString(),
    cache: 'no-store',
    signal: AbortSignal.timeout(10_000),
  });
  const json = (await res.json()) as { status?: unknown; message?: unknown; data?: { common_shipping_charges?: unknown; fast_delivery_charges?: unknown; delivery?: { zone?: unknown; closed_day?: unknown } | null } };
  if (json?.status !== true) {
    if (/not serviceable/i.test(String(json?.message ?? ''))) return null;
    throw new Error('courier check failed');
  }
  const named = (o: unknown): o is { courier_name: string; shippingrate?: unknown; etd?: unknown } => !!(o as { courier_name?: unknown } | null)?.courier_name;
  const common = Array.isArray(json.data?.common_shipping_charges) ? json.data.common_shipping_charges.filter(named) : [];
  if (!common.length && !named(json.data?.fast_delivery_charges)) return null;
  // The zone is the backend's own. Delhi NCR: fast delivery only with Borzo, never the days of a normal courier.
  const { zone, closed_day: closed } = json.data?.delivery ?? {};
  if (zone === 'DELHI' || zone === 'NCR') {
    const offered = closed !== true && common.some((o) => o.courier_name === BORZO && Number(o.shippingrate) > 0);
    return { days: '', borzo: offered ? zone : null };
  }
  // No zone, or one that does not fit the pin code (the backend's zone switch is off): no time at all.
  if (zone !== 'OTHER' || /delhi/i.test(place.state)) return { days: '', borzo: null };
  // The rest of India: the cheapest standard courier.
  const first = [...common].sort((a, b) => Number(a.shippingrate) - Number(b.shippingrate))[0];
  return { days: courierDays(first?.etd), borzo: null };
}

const HOUR = 3_600_000;
const MAX_ANSWERS = 3000;
const answers = new Map<string, { until: number; answer: Promise<DeliveryAnswer> }>();

/** Neither step may keep customers waiting: the pin code lookup has no time limit of its own. */
const withLimit = <T>(work: Promise<T>, ms = 15_000): Promise<T> => {
  let timer: ReturnType<typeof setTimeout>;
  const late = new Promise<never>((_, no) => { timer = setTimeout(() => no(new Error('delivery check took too long')), ms); });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
};

async function ask(pincode: string, kg: number): Promise<DeliveryAnswer> {
  const place = await resolvePincode(pincode);
  if (!place) return { result: 'unknown-pincode' };
  const hit = await askCouriers(pincode, kg, place);
  return hit ? { result: 'yes', city: place.city.trim(), days: hit.days, borzo: hit.borzo } : { result: 'none' };
}

/** A saved answer, if there is one. Two customers asking the same thing share one courier call. */
export const savedAnswer = (pincode: string, kg: number) => {
  const a = answers.get(`${pincode}|${kg}`);
  return a && a.until > Date.now() ? a.answer : null;
};

export function checkDelivery(pincode: string, kg: number): Promise<DeliveryAnswer> {
  const saved = savedAnswer(pincode, kg);
  if (saved) return saved;
  const key = `${pincode}|${kg}`;
  const entry = { until: Date.now() + HOUR, answer: withLimit(ask(pincode, kg)) };
  answers.delete(key);
  if (answers.size >= MAX_ANSWERS) answers.delete(answers.keys().next().value!);
  answers.set(key, entry);
  entry.answer.then(
    // "No courier" can also mean the courier company did not answer, so keep it only a short time.
    (a) => { if (a.result === 'none') entry.until = Date.now() + 5 * 60_000; },
    () => { if (answers.get(key) === entry) answers.delete(key); }, // a failure is never kept
  );
  return entry.answer;
}

/** New courier questions: per visitor (many phones share one address in India) and for the whole site. */
const WINDOW = 60_000;
const PER_VISITOR = 12;
const PER_SITE = 40; // checkout uses the same courier account
let windowEnd = 0;
const asked = new Map<string, number>();
export function mayAsk(visitor: string): boolean {
  if (Date.now() >= windowEnd) { asked.clear(); windowEnd = Date.now() + WINDOW; }
  const mine = asked.get(visitor) ?? 0;
  const all = asked.get('') ?? 0;
  if (mine >= PER_VISITOR || all >= PER_SITE) return false;
  asked.set(visitor, mine + 1).set('', all + 1);
  return true;
}
