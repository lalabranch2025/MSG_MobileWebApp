import type { StadiumLayout } from './stadiums.js';
import { terracePoint, type Terrace } from './terraces.js';

/**
 * Matchday crew inside the bowl. Presentation data only: crew members are never
 * room players, never reserve seats and never collide with real users.
 */
export type CrewRole = 'steward' | 'photographer' | 'camera' | 'ballkid' | 'vendor';
export const CREW_ROLES: readonly CrewRole[] = ['steward', 'photographer', 'camera', 'ballkid', 'vendor'];

export interface CrewStation {
  id: string;
  role: Exclude<CrewRole, 'vendor'>;
  x: number;
  z: number;
  /** Facing direction is (sin yaw, cos yaw), matching the fan and avatar models. */
  yaw: number;
  /** Yaw used after the final whistle; stewards turn from the stands to the pitch. */
  postYaw: number;
  /** Included in the saver profile as well as the default profile. */
  low: boolean;
}

/** A vendor walks up and down one stair aisle of a walkable terrace. */
export interface VendorRoute {
  id: string;
  terraceId: string;
  /** Aisle centre across the terrace, in the terrace's local axis. */
  u: number;
  /** Depth from the front edge (pitch side) where the walk starts and turns back. */
  from: number;
  to: number;
  /** Depths where the vendor pauses and offers the tray to the rows. */
  stops: readonly number[];
  low: boolean;
}

export interface StadiumCrewPlan {
  stations: readonly CrewStation[];
  vendors: readonly VendorRoute[];
}

export interface CrewBudget { stations: number; vendors: number }

function facing(fromX: number, fromZ: number, toX: number, toZ: number) {
  return Math.atan2(toX - fromX, toZ - fromZ);
}

/** Centre of each run of adjacent aisle columns, in terrace-local `u`. */
export function aisleCentres(terrace: Terrace): number[] {
  const columns = [...terrace.aisleColumns].sort((a, b) => a - b);
  const groups: number[][] = [];
  for (const column of columns) {
    const group = groups.at(-1);
    if (group && column - group.at(-1)! === 1) group.push(column);
    else groups.push([column]);
  }
  return groups
    // Edge aisles run along the side rail; vendors stay in the open interior stairs.
    .filter(group => group[0] > 0 && group.at(-1)! < terrace.columns - 1)
    .map(group => ((group[0] + group.at(-1)!) / 2 - (terrace.columns - 1) / 2) * terrace.columnSpacing);
}

function vendorRoute(terrace: Terrace, share: number, low: boolean): VendorRoute | null {
  const centres = aisleCentres(terrace);
  if (!centres.length) return null;
  const u = centres[Math.min(centres.length - 1, Math.round(share * (centres.length - 1)))];
  const top = terrace.rows * terrace.rowDepth - 0.9;
  const to = Math.min(top, 9.5 * terrace.rowDepth);
  const stops: number[] = [];
  for (let row = 2; row * terrace.rowDepth + 0.9 < to; row += 3) stops.push(row * terrace.rowDepth + 0.9);
  return { id: `vendor-${terrace.id}-${centres.indexOf(u)}`, terraceId: terrace.id, u, from: 0.45, to, stops, low };
}

/**
 * Builds the crew from the shared field, goal and terrace data, so every club
 * stadium (and any future one using the same layout fields) gets a placement
 * without hand-authored coordinates. Stations stay on the apron between the
 * touchline and the stands and never stand on the pitch or inside a goal net.
 */
export function createStadiumCrew(layout: StadiumLayout): StadiumCrewPlan {
  const field = layout.field, terraces = layout.terraces;
  if (!field || !terraces?.length) return { stations: [], vendors: [] };
  const cx = field.centerX, cz = field.centerZ, half = field.width / 2;
  const stations: CrewStation[] = [];
  const add = (role: CrewStation['role'], id: string, x: number, z: number, yaw: number, low: boolean, postYaw = yaw) =>
    stations.push({ id: `${role}-${id}`, role, x, z, yaw, postYaw, low });
  const toPitch = (x: number, z: number) => facing(x, z, cx, cz);

  // Stewards stand just in front of the stands and watch the crowd, as at a real fixture.
  for (const [index, offset] of [-30, 0, 30].entries()) {
    const z = cz + offset, low = index === 1;
    add('steward', `west-${index}`, cx - half - 3.6, z, -Math.PI / 2, low, Math.PI / 2);
    add('steward', `east-${index}`, cx + half + 3.6, z, Math.PI / 2, low, -Math.PI / 2);
  }
  for (const [index, side] of [-1, 1].entries())
    add('steward', `far-${index}`, cx + side * 14, field.farZ - 3.6, Math.PI, index === 0, 0);
  for (const terrace of terraces.filter(terrace => terrace.id.startsWith('near'))) {
    // The centre of the entrance stands is where arriving friends spawn; stand toward the outer end.
    const [a, b] = [-8, 8].map(u => terracePoint(terrace, u, -1.4));
    const front = Math.abs(a.x - cx) > Math.abs(b.x - cx) ? a : b;
    add('steward', terrace.id, front.x, front.z, terrace.yaw, terrace.id === 'near-left', terrace.yaw + Math.PI);
  }

  // Photographers kneel beside each goal, clear of the 2 m net.
  for (const [index, dx] of [-9.5, -6.2, 7.4].entries())
    add('photographer', `far-${index}`, cx + dx, field.farZ - 1.6, 0, index !== 1);
  for (const [index, dx] of [-7.4, 6.2, 9.5].entries())
    add('photographer', `near-${index}`, cx + dx, field.nearZ + 1.6, Math.PI, index === 1);

  // Pitch-level broadcast cameras: two on the west touchline, one behind each goal.
  for (const [index, offset] of [-16, 16].entries())
    add('camera', `touchline-${index}`, cx - half - 2.2, cz + offset, Math.PI / 2, index === 0);
  add('camera', 'far-goal', cx + 12.5, field.farZ - 2.4, 0, false);
  add('camera', 'near-goal', cx - 12.5, field.nearZ + 2.4, Math.PI, true);

  // Ball kids wait off the corners and at halfway.
  for (const [index, [sx, z]] of ([[-1, field.farZ - 1.4], [1, field.farZ - 1.4], [-1, field.nearZ + 1.4], [1, field.nearZ + 1.4]] as const).entries()) {
    const x = cx + sx * (half + 1.8);
    add('ballkid', `corner-${index}`, x, z, toPitch(x, z), index === 0 || index === 3);
  }
  for (const [index, [sx, dz]] of ([[1, -4], [-1, 4]] as const).entries()) {
    const x = cx + sx * (half + 1.8), z = cz + dz;
    add('ballkid', `halfway-${index}`, x, z, toPitch(x, z), index === 0);
  }

  const byId = new Map(terraces.map(terrace => [terrace.id, terrace]));
  const vendors = ([['left', 0.3, true], ['left', 0.7, false], ['right', 0.5, true], ['far', 0.5, false]] as const)
    .flatMap(([id, share, low]) => {
      const terrace = byId.get(id);
      const route = terrace && vendorRoute(terrace, share, low);
      return route ? [route] : [];
    });
  return { stations, vendors };
}

export function crewBudget(plan: StadiumCrewPlan, low: boolean): CrewBudget {
  return { stations: plan.stations.filter(station => !low || station.low).length,
    vendors: plan.vendors.filter(route => !low || route.low).length };
}

/** World position on a vendor route; the depth wraps up and back down the aisle. */
export function vendorPoint(route: VendorRoute, terraces: readonly Terrace[], depth: number) {
  const terrace = terraces.find(item => item.id === route.terraceId)!;
  const point = terracePoint(terrace, route.u, depth);
  return { ...point, upYaw: terrace.yaw + Math.PI, downYaw: terrace.yaw };
}
