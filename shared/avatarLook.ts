/**
 * A player's own look, chosen in the bear locker and seen by everyone in the room. Unlike
 * the team kit it does not change with the match. Fur paints the head, ears, cheeks, paws,
 * thighs and tail; the muzzle tone also covers the inner ears and paw pads. A hat takes the
 * supported club's prop colours, like the scarf.
 */
export const FURS = ['honey', 'cocoa', 'cream', 'grey', 'chocolate', 'cinnamon'] as const;
export type Fur = (typeof FURS)[number];

export const FUR_COLOURS: Readonly<Record<Fur, { label: string; fur: string; muzzle: string }>> = {
  honey: { label: '꿀색', fur: '#c99565', muzzle: '#f3d2a6' },
  cocoa: { label: '코코아', fur: '#8f5f3f', muzzle: '#e4bc93' },
  cream: { label: '크림', fur: '#ead7b7', muzzle: '#fff5e3' },
  grey: { label: '회색', fur: '#9b9ea6', muzzle: '#e6e4de' },
  chocolate: { label: '초콜릿', fur: '#634030', muzzle: '#c99d77' },
  cinnamon: { label: '시나몬', fur: '#bb6c3e', muzzle: '#f1c99f' },
};

/** The honey bear players have worn so far. */
export const DEFAULT_FUR: Fur = 'honey';

export const HATS = ['none', 'cap', 'beanie', 'bucket'] as const;
export type Hat = (typeof HATS)[number];
export const HAT_LABELS: Readonly<Record<Hat, string>> = { none: '모자 없음', cap: '응원 캡', beanie: '비니', bucket: '버킷햇' };

export interface AvatarLook { fur: Fur; hat: Hat }
export const DEFAULT_LOOK: AvatarLook = { fur: DEFAULT_FUR, hat: 'none' };

/**
 * Look regions in avatar game files, numbered after the kit regions: a vertex's _REGION is
 * KIT_REGIONS.length + its index + 1. Must match LOOK_REGIONS in assets/blender/sv_avatar.py.
 */
export const LOOK_REGIONS = ['fur', 'muzzle'] as const;

export function isFur(value: unknown): value is Fur {
  return typeof value === 'string' && (FURS as readonly string[]).includes(value);
}

export function isHat(value: unknown): value is Hat {
  return typeof value === 'string' && (HATS as readonly string[]).includes(value);
}

/** A requested look with every unknown part replaced by the default. */
export function chosenLook(requested: unknown): AvatarLook {
  const look = requested && typeof requested === 'object' ? requested as { fur?: unknown; hat?: unknown } : {};
  return { fur: isFur(look.fur) ? look.fur : DEFAULT_FUR, hat: isHat(look.hat) ? look.hat : 'none' };
}

/** The look a player wears; parts from before they existed are the defaults. */
export const lookOf = (player: { look?: Partial<AvatarLook> }): AvatarLook => chosenLook(player.look);
