import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

const modal = vi.hoisted(() => ({ open: false, openLogin: vi.fn() }));
const refresh = vi.hoisted(() => vi.fn());
vi.mock('@/lib/auth-modal', () => ({ useAuthModal: () => ({ ...modal }) }));
const router = { refresh };
vi.mock('next/navigation', () => ({ useRouter: () => router }));

import { InvoiceSignIn } from '../InvoiceSignIn';

describe('invoice after the sign-in has ended', () => {
  beforeEach(() => { modal.open = false; vi.clearAllMocks(); });

  it('asks to sign in, and draws the page again only after the sign-in window closes', () => {
    const { rerender } = render(<InvoiceSignIn />);
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(modal.openLogin).toHaveBeenCalledTimes(1);
    expect(refresh).not.toHaveBeenCalled();
    modal.open = true;
    rerender(<InvoiceSignIn />);
    expect(refresh).not.toHaveBeenCalled();
    modal.open = false;
    rerender(<InvoiceSignIn />);
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});
