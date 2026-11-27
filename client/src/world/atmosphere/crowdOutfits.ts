import { getClub } from '../../../../shared/clubs';
import { getMatch } from '../../../../shared/match';
import type { StadiumDefinition } from '../../../../shared/stadiums';
import { mixedHash } from '../../../../shared/stadiumAtmosphere';
import type { AttachmentKey } from './crowdAttachments';
import type { CrowdSlot } from './npcVisibility';

/**
 * Phase 1 of the crowd concept: colour slots, body proportions and seating
 * areas on the existing fan model. No new shapes; every choice is a stable hash
 * of the point id, so all browsers dress the same fan the same way.
 */

/** Colour slots baked into the fan geometry (`crowdSlot`); -1 keeps the vertex colour. */
export const SLOT = { shirt: 0, accent: 1, sleeve: 2, trousers: 3, shoes: 4, skin: 5, hair: 6, club: 7,
  hat: 8, hatAccent: 9, scarf: 10, scarfAccent: 11 } as const;
export type CrowdSection = 'home' | 'main' | 'hospitality' | 'family' | 'away' | 'general';

interface Kit { top: string; accent: string; sleeve?: string }
interface ClubKits { home: Kit; alt: Kit; retro: Kit; scarf: readonly [string, string] }
// Simplified kits: colour and one trim only. No crests, sponsors or exact season designs.
const KITS: Readonly<Record<string, ClubKits>> = {
  liverpool: { home: { top: '#c8102e', accent: '#f4f1e8' }, alt: { top: '#efe9dc', accent: '#c8102e' },
    retro: { top: '#9d0f22', accent: '#f4f1e8' }, scarf: ['#c8102e', '#f4f1e8'] },
  'manchester-united': { home: { top: '#da291c', accent: '#ffffff' }, alt: { top: '#1d1d1f', accent: '#da291c' },
    retro: { top: '#b51f17', accent: '#f2efe6' }, scarf: ['#da291c', '#1d1d1f'] },
  arsenal: { home: { top: '#db0007', accent: '#f4f1ea', sleeve: '#f4f1ea' }, alt: { top: '#f0c23a', accent: '#1f2d5a' },
    retro: { top: '#7a1028', accent: '#f4f1ea' }, scarf: ['#db0007', '#f4f1ea'] },
  tottenham: { home: { top: '#f5f5f0', accent: '#132257' }, alt: { top: '#132257', accent: '#f5f5f0' },
    retro: { top: '#efeadc', accent: '#132257' }, scarf: ['#132257', '#f5f5f0'] },
};
function kitsFor(clubId: string): ClubKits {
  const known = KITS[clubId];
  if (known) return known;
  const club = getClub(clubId);
  return { home: { top: club.color, accent: club.accent }, alt: { top: club.accent, accent: club.color },
    retro: { top: club.color, accent: club.accent }, scarf: [club.color, club.accent] };
}

const SKIN = ['#f1c7a6', '#e0ac85', '#c98e62', '#a8714a', '#7d5135', '#5a3a26'];
const HAIR = ['#1b1714', '#3a2a20', '#5b3d26', '#8a6a3e', '#c9a66b', '#9a9a96', '#b4562c'];
const GREY_HAIR = ['#9a9a96', '#c7c5bf', '#7d7b76'];
const TROUSERS = ['#2b3a55', '#3b4c6b', '#1f2533', '#2a2a2a', '#4a4f57', '#6b5b44'];
const SHOES = ['#1b1d21', '#efeee8', '#5a4632', '#2d3340'];
const PUFFER = ['#1f2633', '#2b2f36', '#3d4a3a', '#5a4632', '#22324a', '#4a1f26', '#14161a'];
const HOODIE = ['#6b7078', '#2a2d33', '#1f2a44', '#3c3f45'];
const COAT = ['#4b3a2a', '#2f3136', '#5c5a55', '#1d2433'];
const SUIT = ['#1f2430', '#2b2b2e', '#2d3340'];
const CAPS = ['#15171b', '#1f2a44', '#e9e6dd'];
const TWEED = ['#5b5348', '#3a3d42', '#6e6252'];
const BUCKETS = ['#e7dcc2', '#2f3a2e', '#3b3f46'];

/** Share of seats holding a fan, by area. The saver profile keeps 40% of these fans. */
export const SECTION_DENSITY: Readonly<Record<CrowdSection, number>> = {
  home: 0.85, main: 0.6, hospitality: 0.6, family: 0.55, away: 0.7, general: 0.5,
};
export const UPPER_DENSITY = { home: 0.25, other: 0.15 } as const;
export const LOW_DENSITY_RATIO = 0.4;

type Outfit = 'homeKit' | 'scarf' | 'puffer' | 'hoodie' | 'retro' | 'elder' | 'suit' | 'kid' | 'away' | 'awayPuffer' | 'awayHoodie';
const MIX: Readonly<Record<CrowdSection, Readonly<Partial<Record<Outfit, number>>>>> = {
  home: { homeKit: 40, scarf: 30, hoodie: 12, puffer: 10, retro: 8 },
  main: { homeKit: 30, puffer: 22, elder: 15, hoodie: 10, retro: 8, kid: 5, scarf: 10 },
  hospitality: { suit: 80, elder: 20 },
  family: { kid: 35, homeKit: 30, puffer: 20, elder: 15 },
  away: { away: 45, awayPuffer: 35, awayHoodie: 20 },
  general: { homeKit: 35, puffer: 25, hoodie: 15, retro: 10, elder: 10, kid: 5 },
};

/**
 * Seating areas from the shared terrace layout. Every club stadium names its
 * stands differently but uses the same ids: `far` is the home end, `left` the main
 * stand, and the entrance-side `near-right` stand holds the away block (the twelve
 * columns nearest the pitch centre) beside a family area on its outer side.
 */
export function crowdSection(point: CrowdSlot, stadium: StadiumDefinition): CrowdSection {
  // Lower corner chairs (scenery, no seat ID) take the section of the end they wrap into.
  if (isCornerSeat(point)) return point.id.startsWith('corner-low-far-') ? 'home' : 'general';
  if (!point.seatId) return point.id.startsWith('decor-far-') ? 'home' : 'general';
  const seat = stadium.layout.seatById.get(point.seatId);
  const terrace = stadium.layout.terraces?.find(item => item.id === seat?.terraceId);
  if (!seat || !terrace || seat.column === undefined || seat.row === undefined) return 'general';
  const centre = (terrace.columns - 1) / 2;
  if (terrace.id === 'far') return 'home';
  if (terrace.id === 'left') return Math.abs(seat.column - centre) <= 6 && seat.row >= 2 && seat.row <= 8 ? 'hospitality' : 'main';
  if (terrace.id === 'near-right') {
    // Columns run along the stand; the inner end is the one closer to the pitch centre line.
    const fieldX = stadium.layout.field?.centerX ?? 0;
    const innerFirst = Math.abs(seatX(terrace, 0) - fieldX) < Math.abs(seatX(terrace, terrace.columns - 1) - fieldX);
    const fromInner = innerFirst ? seat.column : terrace.columns - 1 - seat.column;
    if (fromInner < 12) return 'away';
    if (fromInner > centre + 1) return 'family';
  }
  return 'general';
}
function seatX(terrace: { x: number; yaw: number; columns: number; columnSpacing: number }, column: number) {
  return terrace.x + Math.cos(terrace.yaw) * (column - (terrace.columns - 1) / 2) * terrace.columnSpacing;
}

function isCornerSeat(point: CrowdSlot) {
  return point.id.startsWith('corner-low-');
}

export function crowdDensity(point: CrowdSlot, stadium: StadiumDefinition) {
  const section = crowdSection(point, stadium);
  // Corner chairs sit beside the walkable stands, so they fill like those seats, not the upper tiers.
  if (!point.seatId && !isCornerSeat(point)) return section === 'home' ? UPPER_DENSITY.home : UPPER_DENSITY.other;
  return SECTION_DENSITY[section];
}

export interface FanLook {
  section: CrowdSection; outfit: Outfit; away: boolean;
  /** sRGB colours packed as 0xRRGGBB, in SLOT order. */
  palette: readonly number[];
  /** Extra shapes over the base fan: winter wear, scarf, hat, a child's head. */
  attachments: readonly AttachmentKey[];
  width: number; height: number;
}

const packed = (hex: string) => parseInt(hex.slice(1), 16);
function shade(hex: string, factor: number) {
  const value = packed(hex);
  const channel = (shift: number) => Math.max(0, Math.min(255, Math.round(((value >> shift) & 255) * factor)));
  return '#' + [16, 8, 0].map(shift => channel(shift).toString(16).padStart(2, '0')).join('');
}
function clashes(a: string, b: string) {
  const x = packed(a), y = packed(b);
  return Math.hypot(((x >> 16) & 255) - ((y >> 16) & 255), ((x >> 8) & 255) - ((y >> 8) & 255), (x & 255) - (y & 255)) < 90;
}

export interface CrowdTeams { home: ClubKits; away: ClubKits; awayKit: Kit }
export function crowdTeams(stadium: StadiumDefinition): CrowdTeams {
  const match = getMatch(stadium.matchId);
  const home = kitsFor(match.homeClubId), away = kitsFor(match.awayClubId);
  // Away supporters switch to their change colours when both home shirts look alike (Liverpool at Old Trafford).
  return { home, away, awayKit: clashes(home.home.top, away.home.top) ? away.alt : away.home };
}

export function dressFan(point: CrowdSlot, stadium: StadiumDefinition, teams: CrowdTeams, seed: number): FanLook {
  const h = (salt: number) => mixedHash(point.id, seed + salt);
  const pick = <T,>(list: readonly T[], salt: number) => list[Math.floor(h(salt) * list.length) % list.length];
  const section = crowdSection(point, stadium);
  const weights = MIX[section];
  const total = Object.values(weights).reduce((sum, value) => sum + (value ?? 0), 0);
  let roll = h(11) * total, outfit = Object.keys(weights)[0] as Outfit;
  for (const [key, value] of Object.entries(weights) as Array<[Outfit, number]>) { if ((roll -= value) < 0) { outfit = key; break; } }
  const away = outfit.startsWith('away');
  const clubKits = away ? teams.away : teams.home;
  const kit = away ? teams.awayKit : outfit === 'retro' ? clubKits.retro : clubKits.home;
  let shirt = kit.top, accent = kit.accent, sleeve = kit.sleeve ?? kit.top;
  let trousers = pick(TROUSERS, 13), shoes = pick(SHOES, 17), hair = pick(HAIR, 19);
  const skin = pick(SKIN, 23), club = clubKits.scarf[0];
  const [scarf, scarfAccent] = clubKits.scarf;
  const attachments: AttachmentKey[] = [];
  let hat: AttachmentKey | null = null, hatColour = scarf, hatAccent = scarfAccent;
  const chance = (salt: number, share: number) => h(salt) < share;
  switch (outfit) {
    case 'homeKit': hat = chance(29, 0.08) ? 'beanie' : chance(29, 0.14) ? 'cap' : null; break;
    case 'scarf':
      accent = scarfAccent === kit.top ? scarf : scarfAccent; attachments.push('scarf');
      hat = chance(29, 0.2) ? 'beanie' : null; break;
    case 'puffer': case 'awayPuffer':
      shirt = sleeve = pick(PUFFER, 31); accent = kit.top; attachments.push('puffer');
      hat = chance(29, 0.55) ? 'beanie' : null; break;
    case 'hoodie': case 'awayHoodie':
      shirt = sleeve = h(37) < 0.3 ? scarf : pick(HOODIE, 41); accent = shade(shirt, 0.72);
      shoes = h(43) < 0.6 ? '#efeee8' : shoes; attachments.push('hood');
      hat = chance(29, 0.55) ? 'cap' : null; break;
    case 'retro': hat = chance(29, 0.55) ? 'bucket' : null; break;
    case 'elder':
      shirt = sleeve = pick(COAT, 47); accent = club; trousers = pick(['#2a2a2a', '#3b3a36', '#4a4f57'], 53);
      hair = pick(GREY_HAIR, 61); attachments.push('coat');
      if (chance(59, 0.5)) attachments.push('scarf');
      hat = chance(29, 0.55) ? 'flatCap' : null; break;
    case 'suit':
      // The jacket hides the chest band; the shirt shows only at the collar, with a club tie.
      shirt = sleeve = trousers = accent = pick(SUIT, 71); shoes = '#1b1d21'; attachments.push('suit'); break;
    case 'kid': attachments.push('kidHead'); break;
    case 'away': hat = chance(29, 0.35) ? 'beanie' : null; break;
    default: break;
  }
  if (hat === 'beanie' && chance(89, 0.3)) { hatColour = pick(PUFFER, 97); hatAccent = shade(hatColour, 0.8); }
  if (hat === 'cap') { hatColour = h(101) < 0.25 ? scarf : pick(CAPS, 103); hatAccent = hatColour; }
  if (hat === 'flatCap') { hatColour = pick(TWEED, 67); hatAccent = hatColour; }
  if (hat === 'bucket') { hatColour = h(107) < 0.3 ? scarf : pick(BUCKETS, 109); hatAccent = shade(hatColour, 0.75); }
  if (hat) attachments.push(hat, 'farHat');
  const kid = outfit === 'kid';
  return {
    section, outfit, away, attachments,
    palette: [shirt, accent, sleeve, trousers, shoes, skin, hair, club, hatColour, hatAccent, scarf, scarfAccent].map(packed),
    width: kid ? 0.72 : 0.92 + h(79) * 0.23,
    height: kid ? 0.72 : 0.94 + h(83) * 0.12,
  };
}
