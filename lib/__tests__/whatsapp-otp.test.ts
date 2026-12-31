import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const P = '9000000199';
let calls: { url: string; body: string; headers: Record<string, string> }[];
const backend = (reply: unknown, status = 200) => {
  calls = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, o: { body: string; headers: Record<string, string> }) => {
    calls.push({ url, ...o });
    if (reply instanceof Error) throw reply;
    return new Response(JSON.stringify(reply), { status });
  }));
};
const call = async (route: 'send-otp' | 'resend-otp' | 'whatsapp-otp', phone = P, ip = '1.1.1.1') => {
  const { POST } = await import(`@/app/api/auth/${route}/route`);
  const r = await POST(new Request('http://x', { method: 'POST', body: JSON.stringify({ phone }), headers: { 'x-real-ip': ip } }));
  return { status: r.status, body: await r.json() };
};
beforeEach(() => vi.resetModules());
afterEach(() => vi.unstubAllGlobals());

it.each(['send-otp', 'resend-otp'] as const)('%s: today’s reply when the switch is off, one more field when it is on', async (route) => {
  backend({ status: true, message: 'x' }); expect((await call(route)).body).toEqual({ ok: true, resendAfterSec: 60 });
  backend({ status: true, sms_failed: true, whatsapp_available: true }); expect((await call(route)).body).toEqual({ ok: true, resendAfterSec: 60, whatsapp: { available: true, smsFailed: true } });
  backend({ status: true, sms_failed: false, whatsapp_available: false }); expect((await call(route)).body).toEqual({ ok: true, resendAfterSec: 60, whatsapp: { available: false, smsFailed: false } });
});

it.each<[unknown, number, string]>([
  [{ status: true, reason: 'sent', message: 'Sent to R*** at a@b.c' }, 200, 'sent'],
  [{ status: true, reason: 'already_sent' }, 200, 'sent'],
  ...['no_code', 'limit', 'not_on_whatsapp', 'send_failed', 'unavailable'].map((reason) => [{ status: false, reason, message: 'x' }, 200, reason] as [unknown, number, string]),
  [{ status: false, reason: 'user_not_found', message: 'not registered' }, 200, 'send_failed'],
  [{}, 404, 'unavailable'],
  [{}, 500, 'send_failed'],
  [new Error('timeout'), 200, 'send_failed'],
])('whatsapp-otp %j → only a plain result, never the backend’s words', async (reply, status, result) => {
  backend(reply, status);
  expect(await call('whatsapp-otp')).toEqual({ status: 200, body: { ok: result === 'sent', result } });
  expect(calls).toHaveLength(1);
  expect(calls[0].url).toMatch(/\/api-otp-whatsapp$/);
  expect(calls[0].body).toBe(`phone=${P}`);
  expect(calls[0].headers['X-AKT-Client-IP']).toBe('1.1.1.1');
});

it('a wrong number never reaches the backend', async () => {
  backend({ status: true });
  expect((await call('whatsapp-otp', '123')).status).toBe(422);
  expect(calls).toHaveLength(0);
});
