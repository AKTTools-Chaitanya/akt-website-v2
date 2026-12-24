// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { useWebOtp } from '@/lib/useWebOtp';

/**
 * AKT-WEBOTP-OFF (2026-12-24): proves WebOTP automatic SMS reading is disabled for the first V2 release.
 *
 * The key move is to simulate a browser that FULLY supports WebOTP (expose `window.OTPCredential` and a
 * spy `navigator.credentials.get`) and then assert that the hook STILL does not call it and reports
 * `supported: false`. If the kill switch were off, `get` would be invoked and `supported` would be true,
 * so this test fails the moment WebOTP is re-enabled without the intended review.
 */

// Minimal harness mirroring how LoginModal consumes the hook (OTP step: enabled true).
function Harness({ rearmKey = 0 }: { rearmKey?: number }) {
  const { supported } = useWebOtp({ enabled: true, rearmKey, onCode: vi.fn() });
  return <span data-testid="supported">{String(supported)}</span>;
}

afterEach(() => {
  cleanup();
  delete (window as unknown as { OTPCredential?: unknown }).OTPCredential;
  delete (navigator as unknown as { credentials?: unknown }).credentials;
});

describe('useWebOtp — WebOTP auto-read temporarily disabled (AKT-WEBOTP-OFF)', () => {
  it('does NOT call navigator.credentials.get() and reports supported:false even on a WebOTP-capable browser', async () => {
    // Simulate a Chromium/Android secure context that would normally drive WebOTP.
    (window as unknown as { OTPCredential: unknown }).OTPCredential = function () {};
    const get = vi.fn().mockResolvedValue({ code: '123456' });
    Object.defineProperty(navigator, 'credentials', { value: { get }, configurable: true });

    const { rerender } = render(<Harness rearmKey={0} />);
    // Re-arm (as a resend would): must still never arm a listener.
    rerender(<Harness rearmKey={1} />);
    // Let any (absent) async effect settle.
    await new Promise((r) => setTimeout(r, 0));

    expect(get).not.toHaveBeenCalled();
    expect(screen.getByTestId('supported').textContent).toBe('false');
  });
});
