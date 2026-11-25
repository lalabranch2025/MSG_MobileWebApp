export interface Club {
  id: string;
  name: string;
  nameKo: string;
  shortName: string;
  color: string;
  accent: string;
}

export const CLUBS: readonly Club[] = [
  { id: 'liverpool', name: 'Liverpool', nameKo: '리버풀', shortName: 'LFC', color: '#c8102e', accent: '#f5d477' },
  { id: 'tottenham', name: 'Tottenham', nameKo: '토트넘', shortName: 'THFC', color: '#132257', accent: '#f5f5f0' },
  { id: 'forest-demo', name: 'FOREST FC', nameKo: '포레스트 FC', shortName: 'FFC', color: '#2a9778', accent: '#e6e8db' },
  { id: 'coral-demo', name: 'CORAL SC', nameKo: '코랄 SC', shortName: 'CSC', color: '#e17458', accent: '#e6e8db' },
  { id: 'manchester-united', name: 'Manchester United', nameKo: '맨체스터 유나이티드', shortName: 'MUFC', color: '#da291c', accent: '#fbe122' },
  { id: 'arsenal', name: 'Arsenal', nameKo: '아스널', shortName: 'ARS', color: '#db0007', accent: '#f4f1ea' },
];

// Implemented home grounds by season. Add clubs here when their maps are ready.
export const SUPPORTED_CLUBS_BY_SEASON = {
  '2026-27': ['liverpool', 'tottenham', 'manchester-united', 'arsenal'],
} as const;

// Venues have no home club; unknown or missing ids fall back to the neutral demo crest.
export function getClub(id?: string): Club {
  return CLUBS.find(club => club.id === id) ?? CLUBS[2];
}
