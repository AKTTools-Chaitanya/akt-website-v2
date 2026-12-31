import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import Loading from '../../app/product/details/[slug]/loading';

describe('product loading page', () => {
  // Shorter than the screen, a product tapped from far down a list opens below its photo and name on phones.
  it('is taller than the screen', () => {
    const { container } = render(<Loading />);
    expect((container.firstChild as HTMLElement).className).toContain('min-h-[200vh]');
  });
});
