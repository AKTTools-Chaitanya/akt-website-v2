/**
 * Hand-written SEO metadata for the Phase-5 priority pages (GSC evidence in PHASE5_GROWTH_AUDIT.md).
 * Keyed by the page's clean pathname. V2-isolated: this overrides the title/description the page
 * would otherwise derive from the CMS/catalogue — it does NOT touch the CMS, backend or slugs, and it
 * never changes the canonical URL. Titles are brand-free (the layout appends "· AKTTOOLS" to child
 * segments). Copy is factual, from the actual products on each page — no invented specs/price/claims.
 */
export interface SeoOverride {
  title?: string;
  description?: string;
  /** Optional on-page intro shown under the listing heading (defaults to `description`). */
  intro?: string;
}

export const SEO_OVERRIDES: Record<string, SeoOverride> = {
  // Parent category of donor + scrap boards (fixes the prior "Mobile Motherboard — AKTTOOLS · AKTTOOLS").
  '/product-category/mobile-motherboard': {
    title: 'Mobile Motherboards — Donor, Scrap & Repair Boards',
    description:
      'Browse mobile motherboards at AKTTOOLS — donor boards for practice and parts, and scrap boards for component harvesting, for phone-repair technicians and service centres.',
  },
  // Real content: iPhone (and other) donor boards "for practice". Intent: "donor motherboard".
  '/product-category/mobile-motherboard/donor-motherboard-': {
    title: 'Donor Motherboards for Practice & Repair',
    description:
      'iPhone and other donor motherboards for practice and parts — boards technicians use to learn board-level repair and salvage components. GST invoice, all-inclusive pricing.',
  },
  // Intent: "scrap motherboard" (also cleans the trailing double space in the CMS name).
  '/product-category/mobile-motherboard/scrap-motherboard-': {
    title: 'Scrap Motherboards for Spare Parts',
    description:
      'Scrap mobile motherboards for spare parts and IC / component harvesting, for repair technicians and service centres. All-inclusive pricing with GST invoice.',
  },
  // Real content: YCS, Quick, Maxx Pamma hot-air / desoldering stations. Intent: "smd rework station".
  '/product-category/mobile-repairing-tools/smd-rework-station': {
    title: 'SMD Rework & Desoldering Stations',
    description:
      'SMD rework and desoldering stations from YCS, Quick, Maxx Pamma and more — hot-air and lead-free stations for board-level mobile repair. GST invoice, shipped across India.',
  },
  // CMS title/description are good; only drop the redundant second brand mention in the title.
  '/product-category/mobile-repairing-tools': {
    title: 'Buy Mobile Repairing Tools — Best Prices Online',
  },
  // PDP (Flash F64): tighter, benefit-led title/description; no price (it changes). Intent: "flash f64".
  '/product/details/flash-f64-ultra-ufs-emmc-programmer-complete-full-kit-set': {
    title: 'Flash F64 Ultra UFS/eMMC Programmer — Full Kit',
    description:
      'Flash F64 Ultra UFS/eMMC programmer — the complete full kit for high-speed mobile chip programming (read/write/repair). Genuine stock, GST invoice, dispatched across India.',
  },
};

export function seoOverride(path: string): SeoOverride | undefined {
  return SEO_OVERRIDES[path];
}
