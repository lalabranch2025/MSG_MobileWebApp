import definition from './match.json' with { type: 'json' }
import { getClub } from './clubs.js'

export interface MatchDefinition {
  id: string
  duration: number
  goalAt: number
  src: string
  home: string
  away: string
  homeKo: string
  awayKo: string
  homeClubId: string
  awayClubId: string
  stadiumId: string
  demo: boolean
  /** Optional YouTube clip for the hanging jumbotron; the MP4 above stays the match clock. */
  youtubeId?: string
}

export const MATCH: MatchDefinition = {
  ...definition, homeClubId: 'forest-demo', awayClubId: 'coral-demo', stadiumId: 'north-end', demo: true,
}

function demoMatch(stadiumId: string, homeClubId: string, awayClubId: string): MatchDefinition {
  const home = getClub(homeClubId), away = getClub(awayClubId)
  return {
    ...MATCH, id: stadiumId + '-demo', stadiumId, homeClubId, awayClubId,
    src: '/media/' + stadiumId + '-demo.mp4',
    home: home.name.toUpperCase(), away: away.name.toUpperCase(), homeKo: home.nameKo, awayKo: away.nameKo,
  }
}

export const MATCHES: readonly MatchDefinition[] = [
  MATCH, demoMatch('anfield', 'liverpool', 'tottenham'), demoMatch('tottenham', 'tottenham', 'liverpool'),
  demoMatch('old-trafford', 'manchester-united', 'liverpool'), demoMatch('emirates', 'arsenal', 'tottenham'),
]

export function getMatch(id?: string): MatchDefinition {
  return MATCHES.find(match => match.id === id) ?? MATCH
}

export function scoreAt(seconds: number, match: MatchDefinition = MATCH): [number, number] {
  return [Number(seconds % match.duration >= match.goalAt), 0]
}
