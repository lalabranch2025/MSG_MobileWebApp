import { TEAM_KITS } from './teamKits.js';

/** Shared demo choices. These values do not represent paid account entitlements. */
export const ROOM_VISIBILITIES = ['private', 'public'] as const;
export type RoomVisibility = (typeof ROOM_VISIBILITIES)[number];
export const MATCHDAY_MOODS = ['quiet', 'chat', 'cheer'] as const;
export type MatchdayMood = (typeof MATCHDAY_MOODS)[number];
export const DEMO_ACCESS = ['sports-pass', 'match-ticket'] as const;
export type DemoAccess = (typeof DEMO_ACCESS)[number];
export const MATCHDAY_PHASES = ['pre', 'live', 'halftime', 'post'] as const;
export type MatchdayPhase = (typeof MATCHDAY_PHASES)[number];
/**
 * Cheering tools held in the right paw: Blender models in their own colours whatever the club
 * (client/src/player/cheerTools.ts), offered at every matchday stadium.
 */
export const CHEER_TOOLS = ['chicken-lightstick', 'ball-horn', 'hand-clapper', 'taegeukgi'] as const;
export type CheerTool = (typeof CHEER_TOOLS)[number];
export const EQUIPMENT = ['scarf', 'flag-stripes', 'flag-checks', 'flag-diagonal', ...CHEER_TOOLS] as const;
export type Equipment = (typeof EQUIPMENT)[number];
export const isCheerTool = (equipment: Equipment | null | undefined): equipment is CheerTool =>
  (CHEER_TOOLS as readonly string[]).includes(equipment ?? '');
// 'chicken' is the box a fan carries after ordering at the square's food truck.
export const SNACKS = ['popcorn', 'drink', 'chicken'] as const;
export type Snack = (typeof SNACKS)[number];

export const PUBLIC_ROOM_CAPACITY = 6;
export const RITUAL_DURATION_MS = 6000;
export const SCARF_RAISE_DURATION_MS = 5000;
export const SNACK_GIFT_DISTANCE = 4;
export const MOOD_LABELS: Record<MatchdayMood, string> = {
  quiet: '조용히 관람', chat: '가벼운 대화', cheer: '열정 응원',
};
export const PHASE_LABELS: Record<MatchdayPhase, string> = {
  pre: '경기 전', live: '경기 진행', halftime: '하프타임', post: '경기 종료 후',
};
export const EQUIPMENT_LABELS: Record<Equipment, string> = {
  scarf: '응원 스카프', 'flag-stripes': '줄무늬 깃발', 'flag-checks': '체크 깃발', 'flag-diagonal': '사선 깃발',
  'chicken-lightstick': '치킨 응원봉', 'ball-horn': '축구공 나팔', 'hand-clapper': '손바닥 짝짝이', taegeukgi: '태극기',
};
export const SNACK_LABELS: Record<Snack, string> = { popcorn: '팝콘', drink: '음료', chicken: '치킨 상자' };

export function isMatchdayStadium(stadiumId: string) {
  return stadiumId === 'anfield' || stadiumId === 'old-trafford' || stadiumId === 'emirates' || stadiumId === 'tottenham';
}

/** Club props in the stadium's own tradition; the cheering tools come after them everywhere. */
function clubEquipment(stadiumId: string): readonly Equipment[] {
  if (stadiumId === 'anfield') return ['scarf'];
  if (stadiumId === 'old-trafford') return ['flag-stripes', 'flag-checks', 'flag-diagonal'];
  // Red-and-white scarves and simple striped banners suit the shared red/cream props.
  if (stadiumId === 'emirates') return ['scarf', 'flag-stripes'];
  // Navy-and-white scarves and striped banners in Tottenham's kit colours.
  if (stadiumId === 'tottenham') return ['scarf', 'flag-stripes'];
  return [];
}

export function equipmentForStadium(stadiumId: string): readonly Equipment[] {
  return isMatchdayStadium(stadiumId) ? [...clubEquipment(stadiumId), ...CHEER_TOOLS] : [];
}

/**
 * Colours for player props and plaza walkers: the red clubs share red and cream; Tottenham wears
 * white and navy. Seated crowds are dressed per fan in `crowdOutfits`.
 */
export interface FanKit { prop: string; trim: string; shirt: string }
const RED_KIT: FanKit = { prop: '#c8323e', trim: '#fff4cf', shirt: '#b33241' };
const TOTTENHAM_KIT: FanKit = { prop: '#1f2f63', trim: '#f3f5f7', shirt: '#e6eaee' };
export function fanKitForStadium(stadiumId: string): FanKit {
  return stadiumId === 'tottenham' ? TOTTENHAM_KIT : RED_KIT;
}

const CLUB_PROPS: Readonly<Record<string, FanKit>> = {
  liverpool: RED_KIT, 'manchester-united': RED_KIT, arsenal: RED_KIT, tottenham: TOTTENHAM_KIT,
};

/**
 * Prop colours (scarf, flag, snack cup) for one player: the club they support, so an away
 * fan at Anfield does not wave the home side's colours. A club without its own prop palette
 * uses its kit's identity colour, and fans without a team keep the stadium's colours.
 */
export function fanPropsFor(team: string | null | undefined, stadiumId: string): Pick<FanKit, 'prop' | 'trim'> {
  if (team && CLUB_PROPS[team]) return CLUB_PROPS[team];
  const kit = team ? TEAM_KITS[team] : undefined;
  if (kit) return { prop: kit.cap, trim: [kit.shirt, kit.number, kit.collarTrim].find(colour => colour !== kit.cap) ?? '#f4f1ea' };
  return fanKitForStadium(stadiumId);
}
