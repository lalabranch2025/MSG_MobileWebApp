type Point = { readonly x: number; readonly z: number };
type Entry<T> = { item: T; index: number };

/** An immutable point index. Callers keep their exact distance/height checks. */
export class SpatialGrid<T extends Point> {
  private readonly columns = new Map<number, Map<number, Entry<T>[]>>();
  private readonly cellSize: number;
  private minX = Infinity;
  private maxX = -Infinity;
  private minZ = Infinity;
  private maxZ = -Infinity;

  constructor(items: readonly T[], cellSize = 4) {
    if (!Number.isFinite(cellSize) || cellSize <= 0) throw new RangeError('Cell size must be positive and finite');
    this.cellSize = cellSize;
    items.forEach((item, index) => {
      if (!Number.isFinite(item.x) || !Number.isFinite(item.z)) return;
      const x = Math.floor(item.x / cellSize), z = Math.floor(item.z / cellSize);
      let column = this.columns.get(x);
      if (!column) { column = new Map(); this.columns.set(x, column); }
      let cell = column.get(z);
      if (!cell) { cell = []; column.set(z, cell); }
      cell.push({ item, index });
      this.minX = Math.min(this.minX, x); this.maxX = Math.max(this.maxX, x);
      this.minZ = Math.min(this.minZ, z); this.maxZ = Math.max(this.maxZ, z);
    });
  }

  /** Visits cells intersecting the query square, without allocating a result array.
   * `index` is the original input order, useful for preserving nearest-point ties.
   */
  forEachNearby(x: number, z: number, radius: number, visit: (item: T, index: number) => void): number {
    if (!Number.isFinite(x) || !Number.isFinite(z) || !Number.isFinite(radius) || radius < 0) return 0;
    const minX = Math.max(this.minX, Math.floor((x - radius) / this.cellSize));
    const maxX = Math.min(this.maxX, Math.floor((x + radius) / this.cellSize));
    const minZ = Math.max(this.minZ, Math.floor((z - radius) / this.cellSize));
    const maxZ = Math.min(this.maxZ, Math.floor((z + radius) / this.cellSize));
    let count = 0;
    for (let cx = minX; cx <= maxX; cx++) {
      const column = this.columns.get(cx);
      if (!column) continue;
      for (let cz = minZ; cz <= maxZ; cz++) {
        const cell = column.get(cz);
        if (!cell) continue;
        for (const entry of cell) { visit(entry.item, entry.index); count++; }
      }
    }
    return count;
  }
}
