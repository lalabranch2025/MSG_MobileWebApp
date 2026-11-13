import definition from './match.json' with { type: 'json' }

export const MATCH = definition

export function scoreAt(seconds: number): [number, number] {
  return [Number(seconds % MATCH.duration >= MATCH.goalAt), 0]
}
