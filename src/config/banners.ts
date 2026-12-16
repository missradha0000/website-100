/**
 * Configure all 10 clickable Sponsored Banner slots here.
 * To place a custom image banner on any slot (1–10):
 *  - Set `isAvailable: false`
 *  - Set `posterImage: '/assets/your-banner.png'` (or any HTTPS image URL)
 *  - Set `url: 'https://advertiser-link.com'`
 * `slotNumber` stays strictly internal in code (hidden from the visible banner UI).
 */
export interface SponsorBanner {
  id: string;
  slotNumber: number; // 1 to 10 (internal only — not displayed on banner UI)
  priceInr: 2000 | 1000;
  tierLabel: 'Prime Slot' | 'Standard Slot';
  /** If true, renders an empty "Your logo here / Advertise here" card linking to the Advertise page */
  isAvailable: boolean;
  /** Optional poster image URL — when provided, displays as full-bleed clickable poster artwork */
  posterImage?: string;
  title: string;
  eyebrow?: string;
  tagline: string;
  ctaLabel?: string;
  url: string;
  accentColor: string;
  surfaceTint: string;
  logoGlyph:
    | 'shield'
    | 'triangle'
    | 'wave'
    | 'bolt'
    | 'cube'
    | 'lock'
    | 'layers'
    | 'compass'
    | 'terminal'
    | 'spark';
}

export const SPONSOR_BANNERS: SponsorBanner[] = [
  // Slots 1-3: Featured Poster Banners (₹2,000/mo Prime Slots — replace posterImage/title/url anytime)
  {
    id: 'slot-1',
    slotNumber: 1,
    priceInr: 2000,
    tierLabel: 'Prime Slot',
    isAvailable: false,
    title: 'VaultGuard VPN',
    eyebrow: 'Featured Sponsor',
    tagline: 'Zero-log encrypted tunnels for private browsing across all devices.',
    ctaLabel: 'Visit Partner',
    url: 'https://example.com/vaultguard',
    accentColor: '#EF4444',
    surfaceTint: 'from-[#EF4444]/14 via-[#2A2A2A] to-[#262626]',
    logoGlyph: 'shield',
  },
  {
    id: 'slot-2',
    slotNumber: 2,
    priceInr: 2000,
    tierLabel: 'Prime Slot',
    isAvailable: false,
    title: 'VergeDeploy Cloud',
    eyebrow: 'Featured Sponsor',
    tagline: 'Instant global edge hosting and zero-config web deployments.',
    ctaLabel: 'Explore Cloud',
    url: 'https://example.com/vergedeploy',
    accentColor: '#6366F1',
    surfaceTint: 'from-[#6366F1]/16 via-[#2A2A2A] to-[#262626]',
    logoGlyph: 'triangle',
  },
  {
    id: 'slot-3',
    slotNumber: 3,
    priceInr: 2000,
    tierLabel: 'Prime Slot',
    isAvailable: false,
    title: 'OceanScale GPU',
    eyebrow: 'Featured Sponsor',
    tagline: 'Predictable cloud compute clusters built for modern builders.',
    ctaLabel: 'Learn More',
    url: 'https://example.com/oceanscale',
    accentColor: '#38BDF8',
    surfaceTint: 'from-[#38BDF8]/14 via-[#2A2A2A] to-[#262626]',
    logoGlyph: 'wave',
  },
  // Slot 4: Open Prime Slot ("Your logo here / Advertise here" visible in first 4 desktop slots)
  {
    id: 'slot-4',
    slotNumber: 4,
    priceInr: 2000,
    tierLabel: 'Prime Slot',
    isAvailable: true,
    title: 'Your logo here',
    tagline: 'Book Prime Banner Slot #4 · ₹2,000 / month',
    ctaLabel: 'Advertise here',
    url: '#advertise',
    accentColor: '#818CF8',
    surfaceTint: 'from-[#2A2A2A] to-[#262626]',
    logoGlyph: 'spark',
  },
  // Slots 5-7: Standard Poster Banners (₹1,000/mo)
  {
    id: 'slot-5',
    slotNumber: 5,
    priceInr: 1000,
    tierLabel: 'Standard Slot',
    isAvailable: false,
    title: 'CipherKey Vault',
    eyebrow: 'Partner Spotlight',
    tagline: 'End-to-end encrypted password & passkey manager for teams.',
    ctaLabel: 'Get Started',
    url: 'https://example.com/cipherkey',
    accentColor: '#34D399',
    surfaceTint: 'from-[#34D399]/14 via-[#2A2A2A] to-[#262626]',
    logoGlyph: 'lock',
  },
  {
    id: 'slot-6',
    slotNumber: 6,
    priceInr: 1000,
    tierLabel: 'Standard Slot',
    isAvailable: false,
    title: 'DraftStack Docs',
    eyebrow: 'Partner Spotlight',
    tagline: 'Fast local-first technical documentation and team wikis.',
    ctaLabel: 'Try Free',
    url: 'https://example.com/draftstack',
    accentColor: '#C084FC',
    surfaceTint: 'from-[#C084FC]/14 via-[#2A2A2A] to-[#262626]',
    logoGlyph: 'layers',
  },
  {
    id: 'slot-7',
    slotNumber: 7,
    priceInr: 1000,
    tierLabel: 'Standard Slot',
    isAvailable: false,
    title: 'ShellCraft Pro',
    eyebrow: 'Partner Spotlight',
    tagline: 'Encrypted SSH & terminal profiles synced across machines.',
    ctaLabel: 'View App',
    url: 'https://example.com/shellcraft',
    accentColor: '#FBBF24',
    surfaceTint: 'from-[#FBBF24]/14 via-[#2A2A2A] to-[#262626]',
    logoGlyph: 'terminal',
  },
  // Slots 8-10: Open Standard Slots (₹1,000/mo)
  {
    id: 'slot-8',
    slotNumber: 8,
    priceInr: 1000,
    tierLabel: 'Standard Slot',
    isAvailable: true,
    title: 'Your logo here',
    tagline: 'Book Banner Slot #8 · ₹1,000 / month',
    ctaLabel: 'Advertise here',
    url: '#advertise',
    accentColor: '#818CF8',
    surfaceTint: 'from-[#2A2A2A] to-[#262626]',
    logoGlyph: 'compass',
  },
  {
    id: 'slot-9',
    slotNumber: 9,
    priceInr: 1000,
    tierLabel: 'Standard Slot',
    isAvailable: true,
    title: 'Your logo here',
    tagline: 'Book Banner Slot #9 · ₹1,000 / month',
    ctaLabel: 'Advertise here',
    url: '#advertise',
    accentColor: '#818CF8',
    surfaceTint: 'from-[#2A2A2A] to-[#262626]',
    logoGlyph: 'cube',
  },
  {
    id: 'slot-10',
    slotNumber: 10,
    priceInr: 1000,
    tierLabel: 'Standard Slot',
    isAvailable: true,
    title: 'Your logo here',
    tagline: 'Book Banner Slot #10 · ₹1,000 / month',
    ctaLabel: 'Advertise here',
    url: '#advertise',
    accentColor: '#818CF8',
    surfaceTint: 'from-[#2A2A2A] to-[#262626]',
    logoGlyph: 'bolt',
  },
];
