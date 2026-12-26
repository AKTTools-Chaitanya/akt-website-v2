import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ProductPhoto } from '../ProductPhoto';

vi.mock('next/image', () => ({
  default: ({ alt, src, onError }: { alt: string; src: string; onError?: () => void }) => <img alt={alt} src={src} onError={onError} />,
}));

describe('ProductPhoto', () => {
  it('shows a placeholder when the photo cannot be loaded, and tries again for a new photo', () => {
    const { rerender } = render(<ProductPhoto src="https://x/gone.jpg" alt="Iron" />);
    fireEvent.error(screen.getByAltText('Iron'));
    expect(screen.queryByAltText('Iron')).toBeNull();
    expect(screen.getByText('No photo')).toBeInTheDocument();
    rerender(<ProductPhoto src="https://x/ok.jpg" alt="Iron" />);
    expect(screen.getByAltText('Iron')).toHaveAttribute('src', 'https://x/ok.jpg');
  });

  it('shows the placeholder when the product has no photo', () => {
    render(<ProductPhoto src="" alt="Iron" />);
    expect(screen.getByTestId('no-photo')).toBeInTheDocument();
  });
});
