import type { PlazaPoint } from '../../../../shared/plazaPeople';

const BEAT_MS = 520;
const ANSWER_DELAY_MS = 240;
const HEARING_DISTANCE = 6;

export interface PlazaClap {
  face: PlazaPoint;
  startsAt: number;
  endsAt: number;
}

interface Fan {
  moment: PlazaPoint;
  fade: number;
  clap?: PlazaClap;
}

function nearest(fans: readonly Fan[], point: PlazaPoint) {
  let best: Fan | undefined, reach = HEARING_DISTANCE;
  for (const fan of fans) {
    const distance = Math.hypot(fan.moment.x - point.x, fan.moment.z - point.z);
    if (distance < reach) { reach = distance; best = fan; }
  }
  return best;
}

/** The nearest visible fan takes four beats. A neighbour joins on beats three and four. */
export function answerPlazaCheer(fans: readonly Fan[], player: PlazaPoint, at: number, now: number, visibleIndices?: readonly number[]) {
  // The central paving lies past the market stalls and ends at the waterfront path.
  if (player.z < 38 || player.z > 60 || now >= at + ANSWER_DELAY_MS + BEAT_MS * 4) return;
  const nearby = fans.filter((fan, index) => fan.moment.z >= 38 && fan.moment.z <= 60 &&
    fan.fade > 0.5 && (!visibleIndices || visibleIndices.includes(index)) &&
    Math.hypot(fan.moment.x - player.x, fan.moment.z - player.z) >= 0.75);
  const lead = nearest(nearby, player);
  if (!lead || (lead.clap && now < lead.clap.endsAt)) return;
  const face = { x: player.x, z: player.z }, startsAt = at + ANSWER_DELAY_MS, endsAt = startsAt + BEAT_MS * 4;
  lead.clap = { face, startsAt, endsAt };
  const neighbour = nearest(nearby.filter(fan => fan !== lead && (!fan.clap || now >= fan.clap.endsAt)), lead.moment);
  if (neighbour) neighbour.clap = { face, startsAt: startsAt + BEAT_MS * 2, endsAt };
}

/** Hands open at the start of a beat and meet halfway through, in front of the chest. */
export function clapClosure(elapsedMs: number) {
  return (1 - Math.cos(elapsedMs * 2 * Math.PI / BEAT_MS)) / 2;
}
