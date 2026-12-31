// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';

let isOpen = true;
vi.mock('@/lib/auth-modal', () => { const m = { get open() { return isOpen; }, closeLogin: vi.fn(), reason: null, clearReason: vi.fn() }; return { useAuthModal: () => m }; });
vi.mock('@/lib/cart', () => ({ useCart: () => ({ refresh: vi.fn() }) }));
import { LoginModal } from '../LoginModal';

type Reply = Record<string, unknown> | Error | Promise<unknown>;
let replies: Record<string, Reply>;
let asked: string[];
beforeEach(() => {
  vi.useFakeTimers(); asked = []; isOpen = true;
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    const name = url.replace('/api/auth/', ''); asked.push(name);
    const r = await replies[name];
    if (r instanceof Error) throw r;
    return { ok: (r as { ok?: boolean }).ok !== false, status: 200, json: async () => r };
  }));
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

const flush = () => act(async () => { await vi.advanceTimersByTimeAsync(0); });
const wait = (s: number) => act(async () => { await vi.advanceTimersByTimeAsync(s * 1000); });
const click = async (name: string | RegExp) => { fireEvent.click(screen.getByRole('button', { name })); await flush(); };
const wa = () => screen.queryByRole('button', { name: 'Get code on WhatsApp' });
const typed = () => screen.getAllByRole('textbox').map((b) => (b as HTMLInputElement).value).join('');
async function start(send: Reply, more: Record<string, Reply> = {}) {
  replies = { 'send-otp': send, ...more };
  render(<LoginModal />);
  fireEvent.change(screen.getByLabelText('Mobile number'), { target: { value: '9000000199' } });
  await click('Send OTP');
}
const SENT = { ok: true, resendAfterSec: 60, whatsapp: { available: true, smsFailed: false } };
const FAILED = { ok: true, resendAfterSec: 60, whatsapp: { available: true, smsFailed: true } };

it('switch off: nothing about WhatsApp, and today’s words', async () => {
  await start({ ok: true, resendAfterSec: 60 });
  expect(screen.getByText('Sent to +91 9000000199')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Resend in 60s' })).toBeDisabled();
  await wait(61);
  expect(screen.getByRole('button', { name: 'Resend OTP' })).toBeEnabled();
  expect(document.body.innerHTML).not.toMatch(/whatsapp/i);
  expect(screen.queryByRole('status')).toBeNull();
});

it('SMS sent: the button comes after 10 seconds, never says the SMS failed, and is never pressed by itself', async () => {
  await start(SENT);
  expect(screen.getByText('Sent to +91 9000000199')).toBeInTheDocument();
  await wait(9); expect(wa()).toBeNull();
  await wait(1); expect(wa()).toBeEnabled();
  expect(screen.getByRole('status')).toHaveTextContent('Didn’t get the code?');
  expect(wa()).toHaveAccessibleDescription('Works only if this number has WhatsApp.');
  expect(screen.queryByText(/could not/i)).toBeNull();
  await wait(600);
  expect(screen.getByRole('button', { name: 'Resend SMS' })).toBeEnabled();
  expect(asked).toEqual(['send-otp']);
});

it('a slow SMS company: the wait looks alive, one tap sends one SMS, and the 10 seconds start with the code screen', async () => {
  let answer!: (v: unknown) => void;
  await start(new Promise((r) => { answer = r; }));
  const sending = screen.getByRole('button', { name: 'Sending…' });
  expect(sending).toBeDisabled();
  expect(sending.querySelector('.animate-spin')).not.toBeNull();
  const number = screen.getByLabelText('Mobile number');
  fireEvent.change(number, { target: { value: '9000000100' } });
  expect(number).toHaveValue('9000000199');
  expect(number).not.toHaveAttribute('readonly'); // read-only can close a phone's keyboard
  fireEvent.click(sending);
  await wait(15);
  expect(asked).toEqual(['send-otp']);
  expect(screen.queryByRole('alert')).toBeNull();
  await act(async () => answer(SENT)); await flush();
  expect(screen.getByText('Sent to +91 9000000199')).toBeInTheDocument();
  await wait(9); expect(wa()).toBeNull();
  await wait(1); expect(wa()).toBeEnabled();
  expect(screen.getByRole('button', { name: 'Resend SMS in 50s' })).toBeDisabled();
});

it('a slow Resend says Sending, not Verifying', async () => {
  let answer!: (v: unknown) => void;
  await start(SENT, { 'resend-otp': new Promise((r) => { answer = r; }) });
  await wait(60); await click('Resend SMS');
  expect(screen.getByRole('button', { name: 'Sending…' })).toBeDisabled();
  expect(screen.queryByText('Verifying…')).toBeNull();
  await act(async () => answer(SENT)); await flush();
  expect(screen.getByRole('button', { name: 'Resend SMS in 60s' })).toBeDisabled();
});

it('SMS failed: says so and offers the button at once', async () => {
  await start(FAILED);
  expect(screen.getByRole('alert')).toHaveTextContent('We could not send the SMS.');
  expect(wa()).toBeEnabled();
  expect(screen.queryByText(/Sent to/)).toBeNull();
  expect(screen.getByRole('button', { name: 'Resend SMS in 60s' })).toBeInTheDocument();
});

it('sent on WhatsApp: the typed code stays, the boxes stay open while it sends, one tap sends one message', async () => {
  let answer!: (v: unknown) => void;
  await start(FAILED, { 'whatsapp-otp': new Promise((r) => { answer = r; }) });
  fireEvent.change(screen.getByLabelText('Digit 1 of 6'), { target: { value: '12' } });
  await click('Get code on WhatsApp');
  const sending = screen.getByRole('button', { name: 'Sending…' });
  expect(sending).toHaveAttribute('aria-disabled', 'true');
  expect(sending).toBeEnabled(); // keeps the keyboard's place
  fireEvent.click(sending);
  for (const b of screen.getAllByRole('textbox')) expect(b).toBeEnabled();
  await act(async () => answer({ ok: true, result: 'sent' })); await flush();
  expect(screen.getByRole('status')).toHaveTextContent('If WhatsApp is available for this number');
  expect(typed()).toBe('12');
  expect(wa()).toBeNull();
  expect(asked).toEqual(['send-otp', 'whatsapp-otp']);
});

it.each([['limit', /Too many requests/], ['no_code', /no longer valid/], ['not_on_whatsapp', /could not reach this number/], ['unavailable', /not available right now/]])('answer %s: clear words, SMS still there', async (result, words) => {
  await start(FAILED, { 'whatsapp-otp': { ok: false, result } });
  await click('Get code on WhatsApp');
  expect(screen.getByRole('status')).toHaveTextContent(words);
  expect(wa()).toBeNull();
  expect(screen.getByRole('button', { name: /^Resend SMS/ })).toBeInTheDocument();
});

it.each([['a lost connection', new Error('offline')], ['WhatsApp refused', { ok: false, result: 'send_failed' }], ['a strange answer', { ok: false, result: 'constructor' }]])('%s may be tried again', async (_, reply) => {
  await start(FAILED, { 'whatsapp-otp': reply });
  wa()!.focus();
  await click('Get code on WhatsApp');
  expect(screen.getByRole('status')).toHaveTextContent('We could not send the code on WhatsApp.');
  expect(screen.queryByRole('alert')).toBeNull();
  expect(wa()).toBeEnabled();
  expect(wa()).toHaveFocus();
  await click('Get code on WhatsApp');
  expect(asked).toEqual(['send-otp', 'whatsapp-otp', 'whatsapp-otp']);
});

it('WhatsApp stopped: no button; a failed SMS is still told honestly', async () => {
  await start({ ...FAILED, whatsapp: { available: false, smsFailed: true } });
  await wait(40);
  expect(screen.getByRole('alert')).toHaveTextContent('We could not send the SMS.');
  expect(wa()).toBeNull();
  cleanup();
  await start({ ...SENT, whatsapp: { available: false, smsFailed: false } });
  await wait(40);
  expect(document.body.innerHTML).not.toMatch(/whatsapp/i);
});

it('a new SMS starts again with 10 seconds; a refused one changes nothing', async () => {
  await start(FAILED, { 'whatsapp-otp': { ok: true, result: 'sent' }, 'resend-otp': { ok: false, message: 'Please wait 20 seconds', retryAfterSec: 20 } });
  await click('Get code on WhatsApp');
  await wait(60); await click('Resend SMS');
  expect(screen.getByRole('status')).toHaveTextContent('If WhatsApp is available for this number');
  replies['resend-otp'] = SENT;
  await wait(20); await click('Resend SMS');
  expect(screen.getByRole('status')).toBeEmptyDOMElement();
  await wait(9); expect(wa()).toBeNull();
  await wait(1); expect(wa()).toBeEnabled();
});

it('a late answer for the first number says nothing about the second', async () => {
  let answer!: (v: unknown) => void;
  await start(FAILED, { 'whatsapp-otp': new Promise((r) => { answer = r; }) });
  await click('Get code on WhatsApp');
  await click('Change number'); await click('Send OTP');
  await act(async () => answer({ ok: true, result: 'sent' })); await flush();
  expect(screen.getByRole('alert')).toHaveTextContent('We could not send the SMS.');
  expect(wa()).toBeEnabled();
});

const later = () => { let done!: (v: unknown) => void; return { reply: new Promise((r) => { done = r; }), done: async (v: unknown) => { await act(async () => done(v)); await flush(); } }; };

it('closed and opened again while waiting: the answer for the first number changes nothing', async () => {
  const a = later(), b = later();
  replies = { 'send-otp': a.reply };
  const { rerender } = render(<LoginModal />);
  const toggle = async (o: boolean) => { isOpen = o; rerender(<LoginModal />); await flush(); };
  const ask = async (n: string) => { fireEvent.change(screen.getByLabelText('Mobile number'), { target: { value: n } }); await click('Send OTP'); };
  await ask('9000000111');
  await toggle(false); await toggle(true);
  replies['send-otp'] = b.reply;
  await ask('9000000222');
  await a.done({ ok: false, message: 'Old error', retryAfterSec: 9 });
  expect(screen.getByRole('button', { name: 'Sending…' })).toBeDisabled(); // the newer wait stays locked
  expect(screen.queryByText('Old error')).toBeNull();
  await b.done(SENT);
  expect(screen.getByText('Sent to +91 9000000222')).toBeInTheDocument();
});

it('a late good answer after the newer one: same number, same typed code', async () => {
  const a = later();
  replies = { 'send-otp': a.reply };
  const { rerender } = render(<LoginModal />);
  fireEvent.change(screen.getByLabelText('Mobile number'), { target: { value: '9000000111' } }); await click('Send OTP');
  isOpen = false; rerender(<LoginModal />); isOpen = true; rerender(<LoginModal />); await flush();
  replies['send-otp'] = SENT;
  fireEvent.change(screen.getByLabelText('Mobile number'), { target: { value: '9000000222' } }); await click('Send OTP');
  fireEvent.change(screen.getByLabelText('Digit 1 of 6'), { target: { value: '12' } });
  await a.done(FAILED);
  expect(screen.getByText('Sent to +91 9000000222')).toBeInTheDocument();
  expect(typed()).toBe('12');
  expect(screen.queryByRole('alert')).toBeNull();
});

it('Change number during a slow Resend: the number can be edited at once, and the late answer is dropped', async () => {
  const a = later();
  await start(SENT, { 'resend-otp': a.reply });
  await wait(60); await click('Resend SMS'); await click('Change number');
  fireEvent.change(screen.getByLabelText('Mobile number'), { target: { value: '9000000333' } });
  expect(screen.getByLabelText('Mobile number')).toHaveValue('9000000333');
  await a.done({ ok: false, message: 'Old error', retryAfterSec: 30 });
  expect(screen.queryByText('Old error')).toBeNull();
  expect(screen.getByRole('button', { name: 'Send OTP' })).toBeEnabled();
});
