import type { Seat } from './seats.js';

export interface Terrace {
  id: string;
  label: string;
  x: number;
  z: number;
  width: number;
  rows: number;
  yaw: number;
  rise: number;
  rowDepth: number;
  columns: number;
  columnSpacing: number;
  aisleColumns: readonly number[];
}

export function terraceLocal(terrace: Terrace, x: number, z: number) {
  const dx = x - terrace.x, dz = z - terrace.z;
  return { u: Math.cos(terrace.yaw) * dx - Math.sin(terrace.yaw) * dz,
    d: Math.sin(terrace.yaw) * dx + Math.cos(terrace.yaw) * dz };
}

export function terracePoint(terrace: Terrace, u: number, d: number) {
  return { x: terrace.x + Math.cos(terrace.yaw) * u + Math.sin(terrace.yaw) * d,
    z: terrace.z - Math.sin(terrace.yaw) * u + Math.cos(terrace.yaw) * d };
}

export function isTerraceAisle(terrace: Terrace, u: number) {
  return terrace.aisleColumns.some(column =>
    Math.abs(u - (column - (terrace.columns - 1) / 2) * terrace.columnSpacing) <= terrace.columnSpacing / 2 + 1e-8);
}

export function terraceAt(terraces: readonly Terrace[], x: number, z: number) {
  return terraces.find(terrace => {
    const { u, d } = terraceLocal(terrace, x, z);
    return Math.abs(u) <= terrace.width / 2 + 1e-8 && d >= -1e-8 && d <= terrace.rows * terrace.rowDepth + 1e-8;
  });
}

// Stair treads and seating rows share this profile in both the scene and movement rules.
export function terraceHeight(terrace: Terrace, u: number, d: number) {
  const clamped = Math.max(0, Math.min(d, terrace.rows * terrace.rowDepth - 1e-6));
  const step = isTerraceAisle(terrace, u) ? terrace.rowDepth / 4 : terrace.rowDepth;
  const rise = isTerraceAisle(terrace, u) ? terrace.rise / 4 : terrace.rise;
  return 0.08 + Math.floor((clamped + 1e-8) / step) * rise;
}

/**
 * Chair footprint around a seat point (half sizes along the row and front-to-back) and
 * the seat surface above the tread. Walking collision uses it; chair models must fit it.
 */
export const CHAIR = { halfWidth: 0.31, halfDepth: 0.23, seatHeight: 0.48 } as const;

export function terraceWalkable(terrace: Terrace, x: number, z: number, radius: number) {
  const { u, d } = terraceLocal(terrace, x, z);
  // Keep the avatar inside the side/back guardrails. The front remains an open entrance.
  if (Math.abs(u) > terrace.width / 2 - radius || d > terrace.rows * terrace.rowDepth - radius) return false;
  const row = Math.max(0, Math.min(terrace.rows - 1, Math.floor(d / terrace.rowDepth)));
  if (Math.abs(d - (row * terrace.rowDepth + 1.25)) >= CHAIR.halfDepth + radius) return true;
  // Only adjacent columns can overlap this point, avoiding a scan through thousands of seats.
  const nearest = Math.round(u / terrace.columnSpacing + (terrace.columns - 1) / 2);
  for (let column = nearest - 1; column <= nearest + 1; column++) {
    if (column < 0 || column >= terrace.columns || terrace.aisleColumns.includes(column)) continue;
    if (Math.abs(u - (column - (terrace.columns - 1) / 2) * terrace.columnSpacing) < CHAIR.halfWidth + radius) return false;
  }
  return true;
}

export function terraceSeats(terraces: readonly Terrace[]): Seat[] {
  return terraces.flatMap(terrace => Array.from({ length: terrace.rows }, (_, row) =>
    Array.from({ length: terrace.columns }, (_, column) => {
      if (terrace.aisleColumns.includes(column)) return null;
      const position = terracePoint(terrace, (column - (terrace.columns - 1) / 2) * terrace.columnSpacing,
        row * terrace.rowDepth + 1.25);
      const floorY = 0.08 + row * terrace.rise;
      return { id: `bowl-${terrace.id}-${row}-${column}`, label: `${terrace.label} ${row + 1}열 ${column + 1}번`,
        ...position, y: floorY + CHAIR.seatHeight, floorY, yaw: terrace.yaw + Math.PI, terraceId: terrace.id, row, column };
    }).filter((seat): seat is NonNullable<typeof seat> => seat !== null)).flat());
}

export type TerraceStyle = 'anfield' | 'tottenham' | 'old-trafford' | 'emirates';

type TerraceNames = Record<'far' | 'left' | 'right' | 'near-left' | 'near-right', string>;
const TERRACE_NAMES: Record<TerraceStyle, TerraceNames> = {
  anfield: { far: '코프 스탠드', left: '서쪽 관중석', right: '동쪽 관중석', 'near-left': '입구 왼쪽 관중석', 'near-right': '입구 오른쪽 관중석' },
  tottenham: { far: '사우스 스탠드', left: '서쪽 관중석', right: '동쪽 관중석', 'near-left': '입구 왼쪽 관중석', 'near-right': '입구 오른쪽 관중석' },
  'old-trafford': { far: '스트레트퍼드 엔드', left: '서 알렉스 퍼거슨 스탠드', right: '서 보비 찰턴 스탠드',
    'near-left': '이스트 스탠드 왼쪽', 'near-right': '이스트 스탠드 오른쪽' },
  // The entrance end is the Clock End, so the far home end faces players as they arrive.
  emirates: { far: '노스 뱅크', left: '웨스트 스탠드', right: '이스트 스탠드', 'near-left': '클락 엔드 왼쪽', 'near-right': '클락 엔드 오른쪽' },
};

export function createTerraces(cx: number, near: number, far: number, width: number, length: number, modern: boolean,
  style: TerraceStyle = modern ? 'tottenham' : 'anfield'): Terrace[] {
  const make = (id: string, label: string, x: number, z: number, span: number, oldRows: number, yaw: number, rise: number): Terrace => {
    const columns = Math.floor(span / 0.92);
    const center = Math.floor((columns - 1) / 2);
    const aisleColumns = Array.from({ length: columns }, (_, column) => column)
      .filter(column => Math.abs(column - center) <= 1 || (Math.abs(column - center) % 15 <= 1 && Math.abs(column - center) >= 14));
    return { id, label, x, z, width: span, rows: Math.floor(oldRows * 1.05 / 1.8), yaw, rise,
      rowDepth: 1.8, columns, columnSpacing: 0.92, aisleColumns };
  };
  const cz = (near + far) / 2;
  const names = TERRACE_NAMES[style];
  // The Emirates bowl rises evenly on three sides; existing stadiums keep their original rakes and seat IDs.
  const bowl = style === 'emirates';
  // Names vary by stadium; all authored stairs and chair coordinates keep the same rules.
  return [
    make('far', names.far, cx, far - 5, width + 12, bowl ? 26 : modern ? 32 : 25, Math.PI, bowl ? 0.82 : modern ? 0.98 : 0.75),
    make('left', names.left, cx - width / 2 - 5, cz, length + 8, bowl ? 26 : modern ? 24 : 28, -Math.PI / 2, bowl ? 0.82 : modern ? 0.76 : 0.9),
    make('right', names.right, cx + width / 2 + 5, cz, length + 8, bowl ? 26 : modern ? 24 : 20, Math.PI / 2, bowl ? 0.82 : modern ? 0.76 : 0.85),
    make('near-left', names['near-left'], cx - 27, 4, 27, 18, 0, 0.82),
    make('near-right', names['near-right'], cx + 27, 4, 27, 18, 0, 0.82),
  ];
}
