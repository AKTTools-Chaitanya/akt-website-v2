import { describe, expect, it, vi } from 'vitest';
import { useState } from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { OtpInput } from '../OtpInput';
import { OTP_LENGTH } from '@/lib/otp';

/** Controlled harness — mirrors how LoginModal holds the OTP value. */
function Harness({ onComplete, error }: { onComplete?: (c: string) => void; error?: string | null }) {
  const [value, setValue] = useState('');
  return <OtpInput value={value} onChange={setValue} onComplete={onComplete} error={error} />;
}

const cells = () => within(screen.getByRole('group')).getAllByRole('textbox') as HTMLInputElement[];

describe('OtpInput (G3 Login L2)', () => {
  it(`renders ${OTP_LENGTH} labelled digit cells with one-time-code autofill on the first`, () => {
    render(<Harness />);
    const inputs = cells();
    expect(inputs).toHaveLength(OTP_LENGTH);
    expect(inputs[0]).toHaveAttribute('autocomplete', 'one-time-code');
    expect(screen.getByRole('group')).toHaveAccessibleName(new RegExp(`${OTP_LENGTH}-digit code`));
  });

  it('a full-code paste distributes across cells and fires onComplete exactly once', () => {
    const onComplete = vi.fn();
    render(<Harness onComplete={onComplete} />);
    fireEvent.paste(cells()[0], { clipboardData: { getData: () => '123456' } });
    expect(cells().map((c) => c.value).join('')).toBe('123456');
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(onComplete).toHaveBeenCalledWith('123456');
  });

  it('does not re-fire onComplete once latched at full length (no double auto-verify)', () => {
    const onComplete = vi.fn();
    render(<Harness onComplete={onComplete} />);
    const first = cells()[0];
    fireEvent.paste(first, { clipboardData: { getData: () => '123456' } });
    // A no-op re-entry (focus/blur) must not re-fire while the value stays complete.
    fireEvent.focus(cells()[5]);
    fireEvent.blur(cells()[5]);
    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  it('typing a digit into a cell updates the value', () => {
    render(<Harness />);
    fireEvent.change(cells()[0], { target: { value: '7' } });
    expect(cells()[0].value).toBe('7');
  });

  it('Backspace clears a filled cell', () => {
    render(<Harness />);
    fireEvent.paste(cells()[0], { clipboardData: { getData: () => '123456' } });
    const last = cells()[5];
    fireEvent.keyDown(last, { key: 'Backspace' });
    expect(cells()[5].value).toBe('');
  });

  it('an error is announced with role=alert and marks the cells invalid', () => {
    render(<Harness error="Wrong code" />);
    expect(screen.getByRole('alert')).toHaveTextContent('Wrong code');
    expect(cells()[0]).toHaveAttribute('aria-invalid', 'true');
  });
});
