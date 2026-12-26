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

  // ---- Category titles written for the previous website, which the move to V2 replaced with
  // "<subcategory> — <category>". Restored with light clean-up; title only, so no page text changes. ----
  '/product-category/co2-laser-and-plotter': { title: 'CO2 Laser & Plotter Machines for Mobile Repair' },
  '/product-category/co2-laser-and-plotter/co2-and-plotter-row-materials': { title: 'Hydrogel Film & Plotter Raw Materials for Screen Protectors' },
  '/product-category/co2-laser-and-plotter/co2-laser-cutting-machines': { title: 'CO2 Laser Cutting Machines for Engraving & Design' },
  '/product-category/co2-laser-and-plotter/plotters': { title: 'Screen Protector Plotter Machines & Hydrogel Film Cutters' },
  '/product-category/mobile-accessories/usb-cables': { title: 'Charging & Data Cables for Mobile Repair' },
  '/product-category/mobile-phone-ic': { title: 'Mobile Phone ICs for Repair — Buy Online' },
  '/product-category/mobile-repairing-tools/activation-board': { title: 'Battery Activation Boards for Mobile Repair' },
  '/product-category/mobile-repairing-tools/blade': { title: 'Mobile Blade Sets & Eagle Blade Box at Best Prices' },
  '/product-category/mobile-repairing-tools/blade-knife-cutters': { title: 'Nipper Cutters for Mobile Repair at Best Prices' },
  '/product-category/mobile-repairing-tools/brush': { title: 'Mobile Cleaning Brushes at Best Prices — Single & Combo Packs' },
  '/product-category/mobile-repairing-tools/cloth': { title: 'Microfiber Cloth & LCD Cleaning Wipes for Mobile Repair' },
  '/product-category/mobile-repairing-tools/electronic-screwdrivers': { title: 'Electric Screwdrivers for Mobile & Electronics Repair' },
  '/product-category/mobile-repairing-tools/fixture-pcb-stand': { title: 'Mobile PCB Stands & Motherboard Repair Fixtures' },
  '/product-category/mobile-repairing-tools/glue-remover-moter': { title: 'OCA Glue Remover Motors at Wholesale Prices' },
  '/product-category/mobile-repairing-tools/light': { title: 'UV Curing Lights & Microscope LED Ring Lights' },
  '/product-category/mobile-repairing-tools/liquid-paste-oil-cloths': { title: 'PPD Solder Pastes, Flux, Liquids & Cleaning Cloths' },
  '/product-category/mobile-repairing-tools/mat-and-rubber': { title: 'Mobile Repairing Pads, Silicone Mats & Heat Insulation Pads' },
  '/product-category/mobile-repairing-tools/microscope': { title: 'Mobile Repairing Microscopes & Cameras at Wholesale Price' },
  '/product-category/mobile-repairing-tools/multimeters': { title: 'Digital Multimeters — Buy Online at Best Price' },
  '/product-category/mobile-repairing-tools/opening-tools-set': { title: 'Mobile Opening Tools Set & Screen Pry Kits' },
  '/product-category/mobile-repairing-tools/paste': { title: 'Solder Paste, Flux & UV Solder Mask for Mobile Repair' },
  '/product-category/mobile-repairing-tools/power-supply': { title: 'DC Power Supply Machines & Boot Cables for Mobile Repair' },
  '/product-category/mobile-repairing-tools/power-supply-cable': { title: 'DC Power Supply Cables & Boot Cables for Mobile Repair' },
  '/product-category/mobile-repairing-tools/refurbished': { title: 'Refurbished Mobile Repair Tools & Machines' },
  '/product-category/mobile-repairing-tools/screen-separators': { title: 'LCD Screen Separator Machines — Vacuum & Manual' },
  '/product-category/mobile-repairing-tools/screewdriver-toolkit': { title: 'Precision Screwdriver Sets & Mobile Repair Toolkits' },
  '/product-category/mobile-repairing-tools/soldering-iron': { title: 'Soldering Irons for Mobile Repairing & Soldering Accessories' },
  '/product-category/mobile-repairing-tools/tweezers': { title: 'Mobile Repairing Tweezers & IC Pick-up Tools' },
  '/product-category/mobile-repairing-tools/wire-cable-tape': { title: 'Wire, Cable & Repair Tape for Mobile Repair' },
  '/product-category/mobile-repairing-tools/wires': { title: 'Soldering, Desolder & Jumper Wires at Best Prices' },
  '/product-category/mobile-spare-parts/back-button-sensor': { title: 'Mobile Back Button Sensors & Home Button Flex' },
  '/product-category/mobile-spare-parts/camera-glass-': { title: 'Mobile Camera Glass for All Models' },
  '/product-category/mobile-spare-parts/charging-flex': { title: 'Mobile Charging Flex & Boards at Best Prices' },
  '/product-category/mobile-spare-parts/connector-jack': { title: 'OG Charging Connectors (CC) — Silver & Gold' },
  '/product-category/mobile-spare-parts/finger-sensor': { title: 'Mobile Finger Sensor Replacement Parts' },
  '/product-category/mobile-spare-parts/main-lcd-flex': { title: 'Main LCD Flex Cables for Vivo, Honor, Samsung & More' },
  '/product-category/mobile-spare-parts/mic-and-audio-jack-': { title: 'OG Mic & Audio Jack Spare Parts for All Models' },
  '/product-category/mobile-spare-parts/network-wire': { title: 'Mobile Network Wire — 6cm to 17cm' },
  '/product-category/mobile-spare-parts/power-volume-flex-switch': { title: 'Power & Volume Flex Cables for Mobile Phones' },
  '/product-category/mobile-spare-parts/ringer-and-speakers': { title: 'Mobile Ringer Box & Loudspeaker Modules for All Models' },
  '/product-category/mobile-spare-parts/sim-tray': { title: 'SIM Card Trays for All Phone Models' },
  '/product-category/oca-machine/laser-machine': { title: 'CO2 Laser Marking & Laser Machines for Mobile Repair' },
  '/product-category/oca-machine/oca-lamination-machine': { title: 'OCA Lamination Machines & Accessories at Best Prices' },
  '/product-category/oca-machine/oca-machine-parts': { title: 'OCA Machine Parts & Accessories for Mobile Repair' },
  '/product-category/oca-sheet-polarizer/oca-sheets': { title: 'OCA Sheets for Mobile Screen Repair & LCD Lamination' },
  '/product-category/oca-sheet-polarizer/polarizers': { title: 'LCD Polarizer Sheets for Mobile & TFT Screen Repair' },
  '/product-category/software/software-activation-': { title: 'Mobile Repair Software Activation & Renewal Codes' },
  '/product-category/software/software-box': { title: 'Mobile Repair Software Box & Flashing Tools' },
  '/product-category/stencils-ic/amaoe-stencil': { title: 'Amaoe Stencils for Mobile Repair at Best Prices' },
  '/product-category/stencils-ic/jtx-stencil': { title: 'JTX Reballing Stencils at Best Prices' },
  '/product-category/stencils-ic/maant-stencils': { title: 'MaAnt IC Reballing Stencils for Mobile Repair' },
  '/product-category/stencils-ic/mechanic-stencil': { title: 'Mechanic Stencils for Mobile PCB & IC Repair' },
  '/product-category/stencils-ic/mechanic-ufo-stencils': { title: 'Mechanic UFO IC Reballing Stencil Sets' },
  '/product-category/stencils-ic/nexfort-stencils': { title: 'Nexfort Reballing Stencils for Mobile Repair' },
  '/product-category/stencils-ic/qianli-stencil': { title: 'Qianli Reballing Stencils at Best Prices' },
  '/product-category/stencils-ic/welsolo-stencils': { title: 'Welsolo IC Reballing Stencils for Mobile Repair' },
  '/product-category/touch-glass-oca-glass/glass': { title: 'Original Mobile Touch Glass at Best Prices' },
  '/product-category/touch-glass-oca-glass/glass-with-oca': { title: 'OCA Glass for iPhone, Samsung & More at Best Prices' },
  '/product-category/touch-glass-oca-glass/iphone-glass': { title: 'iPhone OCA Glass — 6, 7, 8 & Plus Series' },
  '/product-category/touch-glass-oca-glass/touch': { title: 'Original Mobile Touch Screens at Best Prices' },
};

export function seoOverride(path: string): SeoOverride | undefined {
  return SEO_OVERRIDES[path];
}
