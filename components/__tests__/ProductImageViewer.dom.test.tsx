import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ProductImageViewer } from '../ProductImageViewer';
import { ProductGallery } from '../ProductGallery';

// next/image → a plain <img>, so the viewer's presentation is tested without the optimizer.
vi.mock('next/image', () => ({
  default: (p: { alt: string; src: string; onError?: () => void }) => <img alt={p.alt} src={p.src} onError={p.onError} />,
}));

const IMG = (n: number) => `https://akinfotools.com/assets/upload/products/${n}.jpg`;
const scaleOf = () => screen.getByTestId('product-image-viewer').getAttribute('data-scale');

describe('ProductImageViewer — accessibility shell', () => {
  it('is a labelled modal dialog with the full control set', () => {
    render(<ProductImageViewer open images={[IMG(1), IMG(2), IMG(3)]} name="VIVO Y21" onClose={() => {}} />);
    const dialog = screen.getByRole('dialog', { name: /VIVO Y21 image viewer/i });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(screen.getByRole('button', { name: 'Close' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Previous image' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next image' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Zoom in' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Zoom out' })).toBeInTheDocument();
    // The current photo carries an accessible, 1-based position in its alt text.
    expect(screen.getByAltText('VIVO Y21 — photo 1 of 3')).toBeInTheDocument();
  });

  it('is not in the DOM while closed', () => {
    render(<ProductImageViewer open={false} images={[IMG(1)]} name="VIVO" onClose={() => {}} />);
    expect(screen.queryByTestId('product-image-viewer')).toBeNull();
  });

  it('renders no empty viewer when the product has no photo', () => {
    render(<ProductImageViewer open images={[]} name="VIVO" onClose={() => {}} />);
    expect(screen.queryByTestId('product-image-viewer')).toBeNull();
  });
});

describe('ProductImageViewer — paging', () => {
  it('shows no counter and no prev/next for a single photo', () => {
    render(<ProductImageViewer open images={[IMG(1)]} name="VIVO" onClose={() => {}} />);
    expect(screen.queryByTestId('product-image-viewer-counter')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Next image' })).toBeNull();
  });

  it('opens on the index it is handed', () => {
    render(<ProductImageViewer open images={[IMG(1), IMG(2), IMG(3)]} initialIndex={2} name="VIVO" onClose={() => {}} />);
    expect(screen.getByTestId('product-image-viewer-counter')).toHaveTextContent('3 / 3');
  });

  it('wraps forward and backward with the prev/next controls', () => {
    render(<ProductImageViewer open images={[IMG(1), IMG(2), IMG(3)]} name="VIVO" onClose={() => {}} />);
    expect(screen.getByTestId('product-image-viewer-counter')).toHaveTextContent('1 / 3');
    fireEvent.click(screen.getByRole('button', { name: 'Previous image' })); // 1 → wraps to 3
    expect(screen.getByTestId('product-image-viewer-counter')).toHaveTextContent('3 / 3');
    fireEvent.click(screen.getByRole('button', { name: 'Next image' })); // 3 → wraps to 1
    expect(screen.getByTestId('product-image-viewer-counter')).toHaveTextContent('1 / 3');
  });

  it('pages with the arrow keys', () => {
    render(<ProductImageViewer open images={[IMG(1), IMG(2), IMG(3)]} name="VIVO" onClose={() => {}} />);
    fireEvent.keyDown(document.body, { key: 'ArrowRight' });
    expect(screen.getByTestId('product-image-viewer-counter')).toHaveTextContent('2 / 3');
    fireEvent.keyDown(document.body, { key: 'ArrowLeft' });
    fireEvent.keyDown(document.body, { key: 'ArrowLeft' });
    expect(screen.getByTestId('product-image-viewer-counter')).toHaveTextContent('3 / 3'); // 1 → wrap → 3
  });

  it('re-seats on a new index without inheriting the paged-to photo', () => {
    const r = render(<ProductImageViewer open images={[IMG(1), IMG(2), IMG(3)]} initialIndex={0} name="VIVO" onClose={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Next image' }));
    expect(screen.getByTestId('product-image-viewer-counter')).toHaveTextContent('2 / 3');
    r.rerender(<ProductImageViewer open images={[IMG(1), IMG(2), IMG(3)]} initialIndex={2} name="VIVO" onClose={() => {}} />);
    expect(screen.getByTestId('product-image-viewer-counter')).toHaveTextContent('3 / 3');
  });
});

describe('ProductImageViewer — a photo that fails', () => {
  it('shows the placeholder, and paging and zoom still work', () => {
    render(<ProductImageViewer open images={[IMG(1), IMG(2)]} name="VIVO" onClose={() => {}} />);
    fireEvent.error(screen.getByAltText('VIVO — photo 1 of 2'));
    expect(screen.queryByAltText('VIVO — photo 1 of 2')).toBeNull();
    expect(screen.getByTestId('no-photo')).toHaveClass('text-white');
    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    expect(scaleOf()).not.toBe('1.00');
    fireEvent.keyDown(document.body, { key: 'ArrowRight' });
    expect(screen.getByAltText('VIVO — photo 2 of 2')).toBeInTheDocument();
  });
});

describe('ProductImageViewer — close affordances', () => {
  it('closes on the close button', () => {
    const onClose = vi.fn();
    render(<ProductImageViewer open images={[IMG(1)]} name="VIVO" onClose={onClose} />);
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('closes on a backdrop click', () => {
    const onClose = vi.fn();
    render(<ProductImageViewer open images={[IMG(1)]} name="VIVO" onClose={onClose} />);
    fireEvent.click(screen.getByTestId('product-image-viewer-backdrop'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('closes on Esc (inherited from the shared Sheet)', () => {
    const onClose = vi.fn();
    render(<ProductImageViewer open images={[IMG(1)]} name="VIVO" onClose={onClose} />);
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(onClose).toHaveBeenCalled();
  });
});

describe('ProductImageViewer — zoom', () => {
  it('starts at fit with zoom-out disabled', () => {
    render(<ProductImageViewer open images={[IMG(1)]} name="VIVO" onClose={() => {}} />);
    expect(scaleOf()).toBe('1.00');
    expect(screen.getByRole('button', { name: 'Zoom out' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Zoom in' })).toBeEnabled();
  });

  it('zooms in with the control and re-enables zoom-out', () => {
    render(<ProductImageViewer open images={[IMG(1)]} name="VIVO" onClose={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    expect(scaleOf()).toBe('1.20');
    expect(screen.getByRole('button', { name: 'Zoom out' })).toBeEnabled();
  });

  it('caps at max and disables zoom-in there', () => {
    render(<ProductImageViewer open images={[IMG(1)]} name="VIVO" onClose={() => {}} />);
    const zin = screen.getByRole('button', { name: 'Zoom in' });
    for (let i = 0; i < 12; i++) fireEvent.click(zin);
    expect(scaleOf()).toBe('4.00');
    expect(zin).toBeDisabled();
  });

  it('double-click toggles fit → 2.5× → fit', () => {
    render(<ProductImageViewer open images={[IMG(1)]} name="VIVO" onClose={() => {}} />);
    const stage = screen.getByTestId('product-image-viewer-stage');
    fireEvent.doubleClick(stage);
    expect(scaleOf()).toBe('2.50');
    fireEvent.doubleClick(stage);
    expect(scaleOf()).toBe('1.00');
  });

  it('resets the zoom when the photo changes', () => {
    render(<ProductImageViewer open images={[IMG(1), IMG(2)]} name="VIVO" onClose={() => {}} />);
    fireEvent.doubleClick(screen.getByTestId('product-image-viewer-stage'));
    expect(scaleOf()).toBe('2.50');
    fireEvent.click(screen.getByRole('button', { name: 'Next image' }));
    expect(scaleOf()).toBe('1.00');
  });
});

describe('ProductGallery — opens the viewer', () => {
  beforeEach(() => { HTMLElement.prototype.scrollTo = (() => {}) as never; }); // jsdom has none

  it('opens on the active photo from the main image', () => {
    render(<ProductGallery images={[IMG(1), IMG(2), IMG(3)]} name="VIVO" />);
    expect(screen.queryByTestId('product-image-viewer')).toBeNull();
    fireEvent.click(screen.getByTestId('product-gallery-open'));
    expect(screen.getByTestId('product-image-viewer')).toBeInTheDocument();
    expect(screen.getByTestId('product-image-viewer-counter')).toHaveTextContent('1 / 3');
  });

  it('a small photo only selects; the big photo then opens on it', () => {
    render(<ProductGallery images={[IMG(1), IMG(2), IMG(3)]} name="VIVO" />);
    fireEvent.click(screen.getByTestId('product-gallery-thumb-1'));
    expect(screen.queryByTestId('product-image-viewer')).toBeNull();
    fireEvent.click(screen.getByTestId('product-gallery-open'));
    expect(screen.getByTestId('product-image-viewer-counter')).toHaveTextContent('2 / 3');
  });

  it('offers no zoom target when the product has no photo', () => {
    render(<ProductGallery images={[]} name="VIVO" />);
    expect(screen.queryByTestId('product-gallery-open')).toBeNull();
    expect(screen.getByText('No photo')).toBeInTheDocument();
  });
});
