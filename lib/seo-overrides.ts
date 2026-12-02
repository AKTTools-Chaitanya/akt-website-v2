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

  // ---- Phase 5 Batch 3: top-revenue brand pages (no CMS description existed). Copy is factual, from
  // the actual products listed on each brand page; no invented brand claims. ----
  '/product-category/popular-brands/mechanic': {
    title: 'Mechanic — Microscopes, Stencils & Soldering',
    description:
      'Shop genuine Mechanic mobile-repair tools at AKTTOOLS — stereo microscopes, BGA reballing stencils, soldering stations and consumables. GST invoice, dispatched across India.',
  },
  '/product-category/popular-brands/2uul-brand': {
    title: '2UUL — Repair Consumables, Glues & Tools',
    description:
      'Shop genuine 2UUL products at AKTTOOLS — reseal glues, foam removers, PCB cleaning brushes and board-repair consumables and tools. GST invoice, shipped across India.',
  },
  '/product-category/popular-brands/sunshine': {
    title: 'Sunshine — Workstations, Separators & Soldering',
    description:
      'Shop genuine Sunshine repair equipment at AKTTOOLS — combination repair tables, LCD screen separators and soldering tools. GST invoice, dispatched across India.',
  },
  '/product-category/popular-brands/relife': {
    title: 'Relife — Microscopes, Soldering & Tweezers',
    description:
      'Shop genuine Relife tools at AKTTOOLS — autofocus microscope cameras, soldering wick, anti-magnetic tweezers and repair accessories. GST invoice, shipped across India.',
  },
  '/product-category/popular-brands/maant': {
    title: 'MaAnt — Soldering Tips, Fixtures & UV Curing',
    description:
      'Shop genuine MaAnt tools at AKTTOOLS — soldering iron tips, repair fixtures and UV curing lights for board-level mobile repair. GST invoice, dispatched across India.',
  },
  '/product-category/popular-brands/jtx': {
    title: 'JTX — Disassembly Blades & Opening Tools',
    description:
      'Shop genuine JTX tools at AKTTOOLS — limit disassembly blades and precision opening tools for mobile and tablet repair. GST invoice, dispatched across India.',
  },
  '/product-category/popular-brands/amaoe': {
    title: 'Amaoe — BGA Reballing Stencils',
    description:
      'Shop genuine Amaoe BGA reballing stencils at AKTTOOLS for a wide range of phone models and CPUs. GST invoice, dispatched across India.',
  },
  '/product-category/popular-brands/oss-team': {
    title: 'OSS Team — Soldering Stations & Iron Bits',
    description:
      'Shop genuine OSS Team soldering equipment at AKTTOOLS — soldering iron stations and C210 / C115 iron bits for board-level repair. GST invoice, shipped across India.',
  },
  '/product-category/popular-brands/liulon-brand': {
    title: 'LiuLon — PCB Cleaners, Cutting & UV Machines',
    description:
      'Shop genuine LiuLon tools at AKTTOOLS — PCB cleaners, film cutting machines and UV curing machines for mobile repair. GST invoice, dispatched across India.',
  },
  '/product-category/popular-brands/quick': {
    title: 'Quick — Soldering, Rework & Desoldering Stations',
    description:
      'Shop genuine Quick stations at AKTTOOLS — soldering, SMD rework and desoldering stations plus heating elements and spares. GST invoice, dispatched across India.',
  },
  '/product-category/popular-brands/ifixes': {
    title: 'IFIXES — Repair Glues, Polishing & UV Curing',
    description:
      'Shop genuine IFIXES tools at AKTTOOLS — camera repair glues, screen polishing machines and UV curing lamps. GST invoice, dispatched across India.',
  },
  '/product-category/popular-brands/maxx-pamma': {
    title: 'Maxx Pamma — SMD Rework Handles & Cleaners',
    description:
      'Shop genuine Maxx Pamma tools at AKTTOOLS — SMD rework handles, autocut SMD stations and foam cleaners for mobile repair. GST invoice, dispatched across India.',
  },
  '/product-category/popular-brands/sugon': {
    title: 'Sugon — DC Power Supplies & Rework Stations',
    description:
      'Shop genuine Sugon equipment at AKTTOOLS — imported DC power supplies and SMD rework stations for the repair bench. GST invoice, dispatched across India.',
  },
  '/product-category/popular-brands/qianli': {
    title: 'Qianli & Mega-Idea — Diagnostics & Stencils',
    description:
      'Shop genuine Qianli and Mega-Idea tools at AKTTOOLS — Face ID / dot-projector repair detectors, reballing stencils and diagnostic tools. GST invoice, shipped across India.',
  },
  '/product-category/popular-brands/rf4': {
    title: 'RF4 — Microscopes, Soldering & Screwdrivers',
    description:
      'Shop genuine RF4 tools at AKTTOOLS — microscopes and lenses, soldering iron stations and precision screwdriver sets. GST invoice, dispatched across India.',
  },

  // ---- Phase 5 Batch 3: top subcategories that had NO CMS description (others already do). ----
  '/product-category/mobile-phone-ic/power-ic': {
    title: 'Power ICs (PMIC) for Mobile Repair',
    description:
      'Power management ICs (PMICs) and related power chips for mobile motherboard repair, across a wide range of phone models. Genuine components, GST invoice, shipped across India.',
  },
  '/product-category/mobile-repairing-tools/others-professional-tools': {
    title: 'Professional Mobile Repair Tools & Accessories',
    description:
      'Professional mobile-repair tools and accessories at AKTTOOLS — SIM-slot testers, opening pins, flux syringes, polishing machines and more. GST invoice, dispatched across India.',
  },
  '/product-category/mobile-spare-parts/speaker-jali': {
    title: 'Speaker Jali (Mesh) Replacements',
    description:
      'Replacement speaker jali (mesh / grill) for Oppo, Realme, Vivo and other phones — for dust protection and clear audio. Genuine spares, GST invoice, shipped across India.',
  },
};

export function seoOverride(path: string): SeoOverride | undefined {
  return SEO_OVERRIDES[path];
}
