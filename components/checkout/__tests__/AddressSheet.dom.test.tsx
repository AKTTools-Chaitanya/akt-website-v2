import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AddressSheet } from '../AddressSheet';
import type { Address } from '@/lib/addresses-api';

function addr(over: Partial<Address> = {}): Address {
  return {
    id: 1, name: 'Asha Rao', address1: 'A-204, Lake View', address2: '', city: 'Pune', state: 'Maharashtra',
    pincode: '411001', phone: '9876543210', kind: 'Home', instructions: '', is_default: true, ...over,
  };
}

const EXISTING: Address[] = [addr({ id: 1 }), addr({ id: 2, name: 'Office', kind: 'Office', is_default: false })];

function jsonOk(body: unknown) {
  return { ok: true, json: async () => body } as Response;
}

afterEach(() => { vi.restoreAllMocks(); });

const noop = () => {};
const baseProps = {
  open: true as const, mode: 'delivery' as const, addresses: EXISTING, selectedId: 1, defaultId: 1,
  onClose: noop, onChoose: noop, onAdded: noop,
};

describe('AddressSheet — select among saved addresses', () => {
  it('lists every saved address and marks the selected one', () => {
    render(<AddressSheet {...baseProps} />);
    expect(screen.getAllByRole('radio')).toHaveLength(2);
    expect(screen.getByRole('radio', { name: /Asha Rao/ })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('radio', { name: /Office/ })).toHaveAttribute('aria-checked', 'false');
  });

  it('choosing another address reports its id and closes', async () => {
    const onChoose = vi.fn();
    const onClose = vi.fn();
    render(<AddressSheet {...baseProps} onChoose={onChoose} onClose={onClose} />);
    await userEvent.click(screen.getByRole('radio', { name: /Office/ }));
    expect(onChoose).toHaveBeenCalledWith(2);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('AddressSheet — inline add (never leaves checkout)', () => {
  it('"Add a new address" opens an embedded form, Back returns to the list', async () => {
    render(<AddressSheet {...baseProps} />);
    await userEvent.click(screen.getByRole('button', { name: /Add a new address/ }));
    expect(screen.getByText('Add a new address')).toBeInTheDocument(); // the sheet title
    expect(screen.getByLabelText(/enter your pincode/i)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Back to address list/ }));
    expect(screen.getAllByRole('radio').length).toBeGreaterThan(0);
  });

  it('saving a valid address selects the NEW row and closes — without navigating away', async () => {
    const NEW = addr({ id: 99, name: 'Rahul Verma', address1: 'B-12, Orchard', city: 'Bengaluru', state: 'Karnataka', pincode: '560001', is_default: false });
    const NEXT = [...EXISTING, NEW];
    const fetchMock = vi.fn(async (url: string | URL) => {
      const u = String(url);
      if (u.includes('resolve-pincode')) return jsonOk({ ok: true, recognised: true, city: 'Bengaluru', state: 'Karnataka' });
      if (u.includes('/api/addresses')) return jsonOk({ ok: true, data: { addresses: NEXT } });
      throw new Error(`unexpected fetch ${u}`);
    });
    vi.stubGlobal('fetch', fetchMock);

    const onAdded = vi.fn();
    const onChoose = vi.fn();
    const onClose = vi.fn();
    render(<AddressSheet {...baseProps} onAdded={onAdded} onChoose={onChoose} onClose={onClose} />);

    await userEvent.click(screen.getByRole('button', { name: /Add a new address/ }));
    // STEP 1 (pincode) — type it, wait for the lookup to resolve the place, then advance with Continue.
    await userEvent.type(screen.getByLabelText(/enter your pincode/i), '560001');
    await waitFor(() => expect(screen.getByText(/Bengaluru, Karnataka/)).toBeInTheDocument());
    await userEvent.click(screen.getByRole('button', { name: /^Continue$/ }));
    // STEP 2 (details) — the resolved place carries forward; complete name + house and save.
    await userEvent.type(screen.getByLabelText(/full name/i), 'Rahul Verma');
    await userEvent.type(screen.getByLabelText(/flat \/ house \/ building no\./i), 'B-12, Orchard');
    await userEvent.click(screen.getByRole('button', { name: /Save address/ }));

    await waitFor(() => expect(onAdded).toHaveBeenCalledWith(NEXT));
    expect(onChoose).toHaveBeenCalledWith(99); // the freshly added row is auto-selected
    expect(onClose).toHaveBeenCalledTimes(1);
    // a POST to the add endpoint happened; nothing navigated to /account/addresses
    expect(fetchMock).toHaveBeenCalledWith('/api/addresses', expect.objectContaining({ method: 'POST' }));
  });

  it('an unrecognised pincode gates STEP ONE — Continue stays disabled, so Save is never reached', async () => {
    const fetchMock = vi.fn(async (url: string | URL) => {
      const u = String(url);
      if (u.includes('resolve-pincode')) return jsonOk({ ok: true, recognised: false });
      throw new Error(`unexpected fetch ${u}`);
    });
    vi.stubGlobal('fetch', fetchMock);
    const onAdded = vi.fn();
    render(<AddressSheet {...baseProps} onAdded={onAdded} />);
    await userEvent.click(screen.getByRole('button', { name: /Add a new address/ }));
    await userEvent.type(screen.getByLabelText(/enter your pincode/i), '000000');
    // resolve-pincode fired and came back unrecognised
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    // The gate IS step one: the error shows, Continue stays disabled, so step two (and Save) is unreachable
    // and no address POST can ever fire.
    await waitFor(() => expect(screen.getByText(/do not recognise this pincode/i)).toBeInTheDocument());
    expect(screen.getByRole('button', { name: /^Continue$/ })).toBeDisabled();
    expect(screen.queryByRole('button', { name: /Save address/ })).toBeNull();
    expect(onAdded).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalledWith('/api/addresses', expect.objectContaining({ method: 'POST' }));
  });
});
