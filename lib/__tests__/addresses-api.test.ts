import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  listAddresses, addAddress, updateAddress, deleteAddress, setDefaultAddress, resolvePincode,
  AddressUnavailableError,
} from '../addresses-api';

function stubFetch(json: unknown) {
  const calls: Array<{ url: string; init: any }> = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: any) => {
    calls.push({ url: String(url), init });
    return { json: async () => json } as Response;
  }));
  return calls;
}
const body = (calls: Array<{ init: any }>) => new URLSearchParams(calls[calls.length - 1].init.body);
const headers = (calls: Array<{ init: any }>) => calls[calls.length - 1].init.headers as Record<string, string>;

afterEach(() => vi.unstubAllGlobals());

const ROW = {
  id: 59288, fullname: 'Dev Tester', user_phone: '9000003091', address: '12 MG Road', address2: 'Near Park',
  ship: 'Bengaluru', state: 'Karnataka', zipcode: '560087', is_default_address: 1, address_kind: 'Home', delivery_instructions: 'Ring bell',
};

describe('addresses-api — list mapping', () => {
  it('maps backend columns → the website Address shape', async () => {
    stubFetch({ status: true, data: { addresses: [ROW] } });
    const [a] = await listAddresses('tok', 207);
    expect(a).toEqual({
      id: 59288, name: 'Dev Tester', address1: '12 MG Road', address2: 'Near Park', city: 'Bengaluru',
      state: 'Karnataka', pincode: '560087', phone: '9000003091', kind: 'Home', instructions: 'Ring bell', is_default: true,
    });
  });

  it('treats "Records not found." as an EMPTY book, not an error', async () => {
    stubFetch({ status: false, message: 'Records not found.' });
    await expect(listAddresses('tok', 207)).resolves.toEqual([]);
  });

  it('a non-empty failure message throws AddressUnavailableError', async () => {
    stubFetch({ status: false, message: 'Database error occurred.' });
    await expect(listAddresses('tok', 207)).rejects.toBeInstanceOf(AddressUnavailableError);
  });

  it('forwards the RAW token (no Bearer) and the token owner’s user_id (not a browser-chosen one)', async () => {
    const calls = stubFetch({ status: true, data: { addresses: [] } });
    await listAddresses('raw.jwt', 207);
    expect(headers(calls).Authorization).toBe('raw.jwt');
    expect(headers(calls).Authorization).not.toMatch(/bearer/i);
    expect(body(calls).get('user_id')).toBe('207');
    expect(calls[0].url).toMatch(/api-user-addresses$/);
  });
});

describe('addresses-api — writes map to the exact backend field names', () => {
  const input = { name: 'A B', address1: 'L1', address2: 'L2', city: 'Pune', pincode: '411001', is_default: true };

  it('addAddress posts name/address1/address2/postal_code/city/is_default_address', async () => {
    const calls = stubFetch({ status: true });
    const r = await addAddress('tok', 207, input);
    expect(r.ok).toBe(true);
    const b = body(calls);
    expect(calls[0].url).toMatch(/api-add-address$/);
    expect(b.get('name')).toBe('A B');
    expect(b.get('address1')).toBe('L1');
    expect(b.get('address2')).toBe('L2');
    expect(b.get('postal_code')).toBe('411001'); // pincode → postal_code
    expect(b.get('city')).toBe('Pune');
    expect(b.get('is_default_address')).toBe('1');
    expect(b.get('state')).toBeNull(); // state is NEVER posted (server derives it)
  });

  it('updateAddress adds address_id', async () => {
    const calls = stubFetch({ status: true });
    await updateAddress('tok', 207, 42, input);
    expect(calls[0].url).toMatch(/api-update-address$/);
    expect(body(calls).get('address_id')).toBe('42');
  });

  it('setDefaultAddress MUST post is_default_address:1 (AKT-ONEDEFAULT)', async () => {
    const calls = stubFetch({ status: true });
    await setDefaultAddress('tok', 207, 7);
    expect(calls[0].url).toMatch(/api-update-default-address$/);
    expect(body(calls).get('address_id')).toBe('7');
    expect(body(calls).get('is_default_address')).toBe('1');
  });

  it('deleteAddress treats "Records not found." as success (already gone)', async () => {
    stubFetch({ status: false, message: 'Records not found.' });
    await expect(deleteAddress('tok', 207, 7)).resolves.toEqual({ ok: true });
  });
});

describe('addresses-api — pincode resolution', () => {
  it('returns {state,city} from api-show-states', async () => {
    const calls = stubFetch({ status: true, data: { states: { StateName: 'Karnataka', CityName: 'Bengaluru' } } });
    const r = await resolvePincode('560087');
    expect(r).toEqual({ state: 'Karnataka', city: 'Bengaluru' });
    expect(calls[0].url).toMatch(/api-show-states$/);
    expect(body(calls).get('postcode')).toBe('560087');
    expect(headers(calls).Authorization).toBeUndefined(); // public (auth:false)
  });

  it('returns null for an unrecognised pincode', async () => {
    stubFetch({ status: false, message: 'Not found' });
    await expect(resolvePincode('000000')).resolves.toBeNull();
  });
});
