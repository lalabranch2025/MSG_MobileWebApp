import { CLUBS } from './clubs.js';

export type CollarStyle = 'crew' | 'polo';

/**
 * Home kit a bear avatar wears when supporting a club: colours and garment shapes only,
 * with no crests, sponsors, maker marks or club typefaces. Every colour field is one
 * paintable region of the avatar model (assets/blender/avatars/bear.py marks the same
 * regions), so a new club only needs a row here. A trim equal to its base is not drawn.
 *
 * The four Premier League rows follow each club's 2026-27 home kit as shown in its
 * official photos and launch coverage (checked 2026-11-23); see docs/ASSET-PIPELINE.md.
 */
export interface TeamKit {
  clubId: string;
  shirt: string;
  sleeves: string;
  /** Panels down the shirt sides under the arms. */
  sidePanel: string;
  collarStyle: CollarStyle;
  collar: string;
  /** Thin line along the collar edge. */
  collarTrim: string;
  /** Band at the sleeve end and the thin line above it. */
  cuff: string;
  cuffTrim: string;
  shorts: string;
  /** Band round the shorts' leg openings. */
  shortsTrim: string;
  socks: string;
  /** Band at the top of the socks. */
  sockBand: string;
  /** Back number and chest mark. */
  number: string;
  /** Cap or other headwear in the club's identity colour. */
  cap: string;
}

/**
 * Paintable regions in avatar game files, in this order: a vertex's _REGION attribute is
 * its index + 1 (0 keeps the model colour, e.g. fur). Must match KIT_REGIONS in
 * assets/blender/sv_avatar.py; a unit test compares the two.
 */
export const KIT_REGIONS = ['shirt', 'sleeves', 'sidePanel', 'collar', 'collarTrim', 'cuff', 'cuffTrim',
  'shorts', 'shortsTrim', 'socks', 'sockBand', 'number', 'cap'] as const satisfies readonly (keyof TeamKit)[];

const WHITE = '#f4f1ea';

export const TEAM_KITS: Readonly<Record<string, TeamKit>> = {
  // Red with a white-tipped round collar and cuffs, red shorts and socks.
  liverpool: { clubId: 'liverpool', shirt: '#c8102e', sleeves: '#c8102e', sidePanel: '#c8102e',
    collarStyle: 'crew', collar: '#c8102e', collarTrim: WHITE, cuff: '#c8102e', cuffTrim: WHITE,
    shorts: '#c8102e', shortsTrim: WHITE, socks: '#c8102e', sockBand: WHITE, number: WHITE, cap: '#c8102e' },
  // White with a plain round collar, navy cuffs and side panels, navy shorts.
  tottenham: { clubId: 'tottenham', shirt: '#f5f5f0', sleeves: '#f5f5f0', sidePanel: '#132257',
    collarStyle: 'crew', collar: '#f5f5f0', collarTrim: '#f5f5f0', cuff: '#132257', cuffTrim: '#132257',
    shorts: '#132257', shortsTrim: '#f5f5f0', socks: '#f5f5f0', sockBand: '#132257', number: '#132257', cap: '#132257' },
  // Red with a fold-over polo collar edged in white, black-and-white cuffs, white shorts, black socks.
  'manchester-united': { clubId: 'manchester-united', shirt: '#da291c', sleeves: '#da291c', sidePanel: '#da291c',
    collarStyle: 'polo', collar: '#da291c', collarTrim: WHITE, cuff: '#1d1d1f', cuffTrim: WHITE,
    shorts: WHITE, shortsTrim: '#1d1d1f', socks: '#1d1d1f', sockBand: '#da291c', number: WHITE, cap: '#da291c' },
  // Red body with white sleeves, burgundy round collar and cuffs, white shorts with red trim.
  arsenal: { clubId: 'arsenal', shirt: '#db0007', sleeves: WHITE, sidePanel: '#db0007',
    collarStyle: 'crew', collar: '#8a1538', collarTrim: WHITE, cuff: '#8a1538', cuffTrim: '#db0007',
    shorts: WHITE, shortsTrim: '#db0007', socks: WHITE, sockBand: '#db0007', number: WHITE, cap: '#db0007' },
  'forest-demo': { clubId: 'forest-demo', shirt: '#2a9778', sleeves: '#2a9778', sidePanel: '#2a9778',
    collarStyle: 'crew', collar: '#e6e8db', collarTrim: '#2a9778', cuff: '#e6e8db', cuffTrim: '#2a9778',
    shorts: '#e6e8db', shortsTrim: '#2a9778', socks: '#2a9778', sockBand: '#e6e8db', number: '#ffffff', cap: '#2a9778' },
  'coral-demo': { clubId: 'coral-demo', shirt: '#e17458', sleeves: '#e17458', sidePanel: '#e17458',
    collarStyle: 'crew', collar: '#e6e8db', collarTrim: '#e17458', cuff: '#e6e8db', cuffTrim: '#e17458',
    shorts: '#394955', shortsTrim: '#e6e8db', socks: '#e17458', sockBand: '#e6e8db', number: '#24324a', cap: '#e17458' },
};

/** Kit for supporters without a team: today's jersey colour with the original shorts and socks. */
export function neutralKit(jersey: string): TeamKit {
  return { clubId: '', shirt: jersey, sleeves: jersey, sidePanel: jersey, collarStyle: 'crew',
    collar: '#fff6de', collarTrim: '#fff6de', cuff: jersey, cuffTrim: '#fff6de',
    shorts: '#394955', shortsTrim: '#394955', socks: '#fff6de', sockBand: '#fff6de', number: '#fff6de', cap: jersey };
}

export function teamKit(clubId: string | null | undefined, jersey: string): TeamKit {
  return (clubId && TEAM_KITS[clubId]) || neutralKit(jersey);
}

/** Every club that can be chosen must have a kit. */
export const KITLESS_CLUBS = CLUBS.filter(club => !TEAM_KITS[club.id]).map(club => club.id);
