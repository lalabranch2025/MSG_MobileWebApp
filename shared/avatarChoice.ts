import { equipmentForStadium, type Equipment } from './matchday.js';

/**
 * Rules for the look a guest brings from the entry locker. The server applies them to new
 * guests and the client uses them to show what a saved choice becomes in this room, so both
 * agree without a round trip.
 */

/** Team to support: one of the match's clubs, or null for no team; anything else is the home side. */
export function chosenTeam(requested: unknown, teams: readonly string[]): string | null {
  if (requested === null) return null;
  return typeof requested === 'string' && teams.includes(requested) ? requested : teams[0] ?? null;
}

/** Prop to carry: one the stadium offers; anything else leaves the hands free. */
export function chosenEquipment(requested: unknown, stadiumId: string): Equipment | null {
  const offered: readonly string[] = equipmentForStadium(stadiumId);
  return typeof requested === 'string' && offered.includes(requested) ? requested as Equipment : null;
}
