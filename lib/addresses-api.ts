import { config } from './config';

/**
 * Central server-side ADDRESS client over the shared New-App "react-api" (one backend, one contract).
 * Replaces the storefront_v2 address path. Raw-token header, exactly like the rest of 4B.2.
 *
 * CONTRACT (verified from current staging source — react-api/controllers/User.php,
 * routes.php, and the akt_address_tbl schema):
 *   api-user-addresses        POST {user_id}                 + raw token  → {data:{addresses:[row]}}
 *   api-add-address           POST {name,address1,address2?,postal_code,city,is_default_address?,
 *                                   address_kind?,delivery_instructions?, user_id} + raw token
 *   api-update-address        POST {address_id, ...same...}   + raw token
 *   api-update-default-address POST {address_id, user_id}      + raw token
 *   api-delete-address        POST {address_id, user_id}       + raw token
 *
 * Notes from source:
 *   - Identity is the TOKEN owner (AKT-IDOR); `user_id` is required-by-validation but IGNORED by the
 *     backend. We still send the token OWNER's id (resolved server-side), never a browser-chosen one.
 *   - STATE is derived server-side from the pincode (`checkValidState`); the client never sends it.
 *   - There is NO per-address phone field in add/update (the account phone is used).
 *   - A list with no rows answers status:false "Records not found." — that is EMPTY, not an error.
 *   - Setting is_default clears the customer's other defaults (scoped); deleting the default promotes
 *     the latest remaining address. We render whatever the backend returns and invent no rules.
 */

/** The address shape the website UI consumes (mapped from akt_address_tbl columns). */
export interface Address {
  id: number;
  name: string;         // ← fullname
  address1: string;     // ← address
  address2: string;     // ← address2
  city: string;         // ← ship
  state: string;        // ← state (server-derived, read-only)
  pincode: string;      // ← zipcode
  phone: string | null; // ← user_phone (legacy/optional)
  kind: string;         // ← address_kind
  instructions: string; // ← delivery_instructions
  is_default: boolean;  // ← is_default_address
}

/** What the BFF accepts from the browser (validated by addressBody). */
export interface AddressInput {
  name: string;
  address1: string;
  address2?: string;
  city: string;
  pincode: string;
  is_default?: boolean;
  kind?: string;
  instructions?: string;
}

export class AddressUnavailableError extends Error {
  constructor() {
    super('Your addresses are temporarily unavailable.');
    this.name = 'AddressUnavailableError';
  }
}

const EMPTY_MESSAGES = /records not found|no address|address(es)? not found/i;
const str = (v: unknown): string => (typeof v === 'string' ? v : v == null ? '' : String(v));
const truthy = (v: unknown): boolean => v === 1 || v === '1' || v === true;

function toAddress(r: Record<string, unknown>): Address {
  return {
    id: Number(r.id) || 0,
    name: str(r.fullname),
    address1: str(r.address),
    address2: str(r.address2),
    city: str(r.ship),
    state: str(r.state),
    pincode: str(r.zipcode),
    phone: r.user_phone ? str(r.user_phone) : null,
    kind: str(r.address_kind),
    instructions: str(r.delivery_instructions),
    is_default: truthy(r.is_default_address),
  };
}

async function post(
  path: string,
  body: Record<string, string | number | undefined>,
  token: string,
  userId: number | string,
): Promise<{ status: boolean; data: Record<string, unknown>; message: string }> {
  if (config.readOnly) {
    throw new Error(`[read-only guard] Blocked address write "${path}" — API_READ_ONLY is on. Point at staging.`);
  }
  const form = new URLSearchParams();
  // The backend ignores this user_id (it binds to the token), but we send the token OWNER's id —
  // resolved server-side by validatedSession — never a browser-chosen id.
  form.append('user_id', String(userId));
  for (const [k, v] of Object.entries(body)) if (v !== undefined && v !== '') form.append(k, String(v));
  let json: { status?: boolean; data?: unknown; message?: unknown };
  try {
    const res = await fetch(`${config.apiBase}/${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Authorization: token, // RAW — no "Bearer"
      },
      body: form.toString(),
      cache: 'no-store',
    });
    json = await res.json();
  } catch (err) {
    console.error(`[addresses-api] ${path} → fetch failed:`, err instanceof Error ? err.message : err);
    throw new AddressUnavailableError();
  }
  const message = typeof json?.message === 'string' ? json.message : '';
  const data = (json?.data && typeof json.data === 'object' ? json.data : {}) as Record<string, unknown>;
  return { status: json?.status === true, data, message };
}

/** Map an AddressInput to the backend's exact field names. */
function toBackendFields(input: AddressInput): Record<string, string | number | undefined> {
  return {
    name: input.name,
    address1: input.address1,
    address2: input.address2 ?? '',
    postal_code: input.pincode,
    city: input.city,
    is_default_address: input.is_default ? '1' : '0',
    address_kind: input.kind,
    delivery_instructions: input.instructions,
  };
}

/** api-user-addresses — the token owner's address book ("Records not found." → []). */
export async function listAddresses(token: string, userId: number | string): Promise<Address[]> {
  const r = await post('api-user-addresses', {}, token, userId);
  if (!r.status) {
    if (EMPTY_MESSAGES.test(r.message)) return [];
    throw new AddressUnavailableError();
  }
  const rows = Array.isArray(r.data.addresses) ? (r.data.addresses as Record<string, unknown>[]) : [];
  return rows.map(toAddress);
}

export interface AddressWriteResult {
  ok: boolean;
  message?: string;
}

/** api-add-address — the backend validates address content, derives state, scopes the default. */
export async function addAddress(token: string, userId: number | string, input: AddressInput): Promise<AddressWriteResult> {
  const r = await post('api-add-address', toBackendFields(input), token, userId);
  return { ok: r.status, message: r.message || undefined };
}

export async function updateAddress(token: string, userId: number | string, id: number, input: AddressInput): Promise<AddressWriteResult> {
  const r = await post('api-update-address', { address_id: id, ...toBackendFields(input) }, token, userId);
  return { ok: r.status, message: r.message || undefined };
}

export async function deleteAddress(token: string, userId: number | string, id: number): Promise<AddressWriteResult> {
  const r = await post('api-delete-address', { address_id: id }, token, userId);
  if (!r.status && EMPTY_MESSAGES.test(r.message)) return { ok: true }; // already gone → success
  return { ok: r.status, message: r.message || undefined };
}

export async function setDefaultAddress(token: string, userId: number | string, id: number): Promise<AddressWriteResult> {
  // MUST post is_default_address:1 (AKT-ONEDEFAULT) — the backend branches on it; without it the
  // endpoint ADDS a default row instead of MOVING the default.
  const r = await post('api-update-default-address', { address_id: id, is_default_address: '1' }, token, userId);
  return { ok: r.status, message: r.message || undefined };
}

/**
 * Resolve a 6-digit pincode to its state/city via `api-show-states` (auth:false) — the New-App
 * parity behaviour: on the form, the state (and city when the backend returns one) is derived and
 * LOCKED, and an unrecognised pincode blocks the save. Returns null for an unknown pincode.
 */
export async function resolvePincode(pincode: string): Promise<{ state: string; city: string } | null> {
  const form = new URLSearchParams({ postcode: pincode });
  let json: { status?: boolean; data?: { states?: { StateName?: unknown; CityName?: unknown } } };
  try {
    const res = await fetch(`${config.apiBase}/api-show-states`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
      cache: 'no-store',
    });
    json = await res.json();
  } catch {
    throw new AddressUnavailableError();
  }
  if (json?.status !== true || !json.data?.states) return null;
  const state = str(json.data.states.StateName);
  if (!state) return null;
  return { state, city: str(json.data.states.CityName) };
}
