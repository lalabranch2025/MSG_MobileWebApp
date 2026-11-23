import { CLUBS } from './clubs.js';

/**
 * Home kit colours a bear avatar wears when supporting a club. Colours only: no crests,
 * sponsors or club typefaces. Each field is one paintable region of the avatar model
 * (assets/blender/avatars marks the same regions), so a new club only needs a row here.
 */
export interface TeamKit {
  clubId: string;
  /** Shirt body. */
  shirt: string;
  sleeves: string;
  /** Collar, cuffs and wristbands. */
  collar: string;
  shorts: string;
  socks: string;
  /** Back number and chest mark. */
  number: string;
  /** Cap or other headwear in the club's identity colour. */
  cap: string;
}

export const TEAM_KITS: Readonly<Record<string, TeamKit>> = {
  liverpool: { clubId: 'liverpool', shirt: '#c8102e', sleeves: '#c8102e', collar: '#f4f1ea', shorts: '#c8102e', socks: '#c8102e', number: '#f4f1ea', cap: '#c8102e' },
  tottenham: { clubId: 'tottenham', shirt: '#f5f5f0', sleeves: '#f5f5f0', collar: '#132257', shorts: '#132257', socks: '#f5f5f0', number: '#132257', cap: '#132257' },
  'manchester-united': { clubId: 'manchester-united', shirt: '#da291c', sleeves: '#da291c', collar: '#f4f1ea', shorts: '#f4f1ea', socks: '#1d1d1f', number: '#f4f1ea', cap: '#da291c' },
  arsenal: { clubId: 'arsenal', shirt: '#db0007', sleeves: '#f4f1ea', collar: '#f4f1ea', shorts: '#f4f1ea', socks: '#f4f1ea', number: '#f4f1ea', cap: '#db0007' },
  'forest-demo': { clubId: 'forest-demo', shirt: '#2a9778', sleeves: '#2a9778', collar: '#e6e8db', shorts: '#e6e8db', socks: '#2a9778', number: '#ffffff', cap: '#2a9778' },
  'coral-demo': { clubId: 'coral-demo', shirt: '#e17458', sleeves: '#e17458', collar: '#e6e8db', shorts: '#394955', socks: '#e17458', number: '#24324a', cap: '#e17458' },
};

/** Kit for supporters without a team: today's jersey colour with the original shorts and socks. */
export function neutralKit(jersey: string): TeamKit {
  return { clubId: '', shirt: jersey, sleeves: jersey, collar: '#fff6de', shorts: '#394955', socks: '#fff6de', number: '#fff6de', cap: jersey };
}

export function teamKit(clubId: string | null | undefined, jersey: string): TeamKit {
  return (clubId && TEAM_KITS[clubId]) || neutralKit(jersey);
}

/** Every club that can be chosen must have a kit. */
export const KITLESS_CLUBS = CLUBS.filter(club => !TEAM_KITS[club.id]).map(club => club.id);
