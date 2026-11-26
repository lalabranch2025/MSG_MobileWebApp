/**
 * A player's own look, chosen in the bear locker and seen by everyone in the room. Unlike
 * the team kit it does not change with the match. Fur paints the head, ears, cheeks, paws,
 * thighs and tail; the muzzle tone also covers the inner ears and paw pads.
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

export interface AvatarLook { fur: Fur }
export const DEFAULT_LOOK: AvatarLook = { fur: DEFAULT_FUR };

/**
 * Look regions in avatar game files, numbered after the kit regions: a vertex's _REGION is
 * KIT_REGIONS.length + its index + 1. Must match LOOK_REGIONS in assets/blender/sv_avatar.py.
 */
export const LOOK_REGIONS = ['fur', 'muzzle'] as const;

export function isFur(value: unknown): value is Fur {
  return typeof value === 'string' && (FURS as readonly string[]).includes(value);
}

/** A requested look with every unknown part replaced by the default. */
export function chosenLook(requested: unknown): AvatarLook {
  const fur = requested && typeof requested === 'object' ? (requested as { fur?: unknown }).fur : undefined;
  return { fur: isFur(fur) ? fur : DEFAULT_FUR };
}

/** The look a player wears; players from before looks existed wear the default. */
export const lookOf = (player: { look?: AvatarLook }): AvatarLook => player.look ?? DEFAULT_LOOK;
