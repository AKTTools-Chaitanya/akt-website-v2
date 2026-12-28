import { describe, expect, it } from 'vitest';
import { searchNames, shortName } from '../search-names';
import type { NormalizedSection } from '../home';
import type { Product } from '../types';

const list = (key: string, names: string[]) =>
  ({ renderKey: key, key, kind: 'products', personalised: false, products: names.map((pro_name, pro_id) => ({ pro_id, pro_name }) as Product) }) as NormalizedSection;

describe('shortName', () => {
  it.each([
    ['Amtech RMA-223 Flux Paste-Copy', 'Amtech RMA-223 Flux Paste'],
    ['Flux Paste - Copy (2)', 'Flux Paste'],
    ['Relife RL-080 Nano Cleaning Sponge', 'Relife RL-080 Nano Cleaning'],
    ['6 Pin Type-C Charging Connector Port for Smartphone Motherboard Repair', '6 Pin Type-C Charging Connector'],
    ['PMI632-902-00 IC FOR REDMI 8, 8A, NOTE 8', 'PMI632-902-00 IC FOR REDMI 8'],
    ['Mechanic Solder Paste Tin Tool (Green edition)', 'Mechanic Solder Paste Tin Tool'],
    ['5G 4PIN SILVER  SMALL ON OFF SWITCH', '5G 4PIN SILVER SMALL ON OFF'],
    ['Screen Glue Remover Machine for iPhone', 'Screen Glue Remover Machine'],
    ['Copy Stand', 'Copy Stand'],
    ['Eagle Blade', 'Eagle Blade'],
  ])('%s', (from, to) => expect(shortName(from)).toBe(to));
});

it('shortName is quick on a long run of dashes', () => {
  const name = `a${'-'.repeat(26)}x`;
  const t = performance.now();
  expect(shortName(name)).toBe(name);
  expect(performance.now() - t).toBeLessThan(100); // a repeat inside a repeat took over half a second
});

describe('searchNames', () => {
  const tools = ['Eagle Blade', 'Red and Black Chimti', 'Amtech RMA-223 Flux Paste-Copy', 'Eagle Blade 5pcs Set', '1/2 INCH DOCTOR TAPE', 'BIT Cleaner Foam Pad'];
  const stencil = ['SMALL SIZE BATTERY FUSE IC', 'Android Light Coil Model D 10.uh 3x3 IC', 'BIG SIZE BATTERY FUSE IC', 'Android Light Coil Model A 2.2UH 2x2.5 IC', 'WTR2965 OG IC'];
  it('takes 4 tools, 3 spare parts and 3 stencil / IC, best seller first, without near-duplicates', () => {
    expect(searchNames([list('hot_selling_stencil', stencil), list('deals', ['Not hot']), list('hot_selling_tools', tools), list('hot_selling_spare', ['Doctor Tape', 'V5 Gold OG CC'])])).toEqual([
      'Eagle Blade', 'Red and Black Chimti', 'Amtech RMA-223 Flux Paste', '1/2 INCH DOCTOR TAPE',
      'V5 Gold OG CC',
      'SMALL SIZE BATTERY FUSE IC', 'Android Light Coil Model D 10.uh', 'WTR2965 OG IC',
    ]);
  });
  it('follows the list when the best seller changes', () => {
    expect(searchNames([list('hot_selling_tools', ['Sunshine Iron', ...tools])])[0]).toBe('Sunshine Iron');
  });
  it('is empty without the lists', () => expect(searchNames([list('deals', ['x'])])).toEqual([]));
});
