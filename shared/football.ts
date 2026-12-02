import { JUMP_DURATION_MS, type BallSnapshot, type Player } from './protocol.js';
import { PLAYER_RADIUS } from './northEnd.js';
import { groundHeight } from './movement.js';
import type { StadiumLayout } from './stadiums.js';
import { goalObstacles } from './goals.js';

export const BALL_RADIUS = 0.18;
export const BALL_IDLE_MS = 5 * 60_000;
export const BALL_MAX_SPEED = 12;
export const BALL_FRICTION = 1.5;
const contactRadius = PLAYER_RADIUS + BALL_RADIUS;
type Point = { x: number; z: number };
type State = Omit<BallSnapshot, 'roomId' | 'sequence' | 'serverTime'>;

/** A room owns this simulation. Clients receive snapshots, never submit ball commands. */
export class RoomFootball {
  readonly state: State;
  lastTouchAt: number;
  revision = 0;
  importantRevision = 0;
  private sequence = 0;
  private ignored = new Set<string>();
  private touched = new Map<string, number>();
  /** Extra round posts (the 박 stands at halftime); the ball bounces off them like goal posts. */
  private posts: readonly { x: number; z: number; radius: number }[] = [];

  constructor(private layout: StadiumLayout, now: number) {
    const field = layout.field!;
    this.state = { x: field.centerX, z: field.centerZ, vx: 0, vz: 0, phase: 'playing', goalId: null, resetAt: null, resetId: 0 };
    this.lastTouchAt = now;
  }

  snapshot(roomId: string, now: number): BallSnapshot {
    return { ...this.state, roomId, sequence: ++this.sequence, serverTime: now };
  }

  private eligible(player: Player, now: number) {
    return !player.seatId && groundHeight(player.x, player.z, this.layout) < 0.1
      && (player.jumpAt === null || now - player.jumpAt >= JUMP_DURATION_MS);
  }

  forget(id: string) { this.ignored.delete(id); this.touched.delete(id); }

  setPosts(posts: readonly { x: number; z: number; radius: number }[]) { this.posts = posts; }

  /** Put the ball at rest at `spot` (as after a reset), e.g. out of the way of a halftime game. */
  park(spot: Point, now: number, players: Iterable<Player>) { this.reset(now, players, spot); }

  private reset(now: number, players: Iterable<Player>, spot?: Point) {
    const field = this.layout.field!, ball = this.state;
    Object.assign(ball, { x: spot?.x ?? field.centerX, z: spot?.z ?? field.centerZ, vx: 0, vz: 0,
      phase: 'playing', goalId: null, resetAt: null, resetId: ball.resetId + 1 });
    this.lastTouchAt = now;
    this.ignored.clear(); this.touched.clear();
    for (const player of players) {
      if (Math.hypot(player.x - ball.x, player.z - ball.z) < contactRadius + 0.06) this.ignored.add(player.id);
    }
    this.revision++; this.importantRevision++;
  }

  private finish(phase: 'goal' | 'out', now: number, goalId: State['goalId'] = null) {
    Object.assign(this.state, { phase, goalId, vx: 0, vz: 0, resetAt: now + (phase === 'goal' ? 2000 : 3000) });
    this.revision++; this.importantRevision++;
  }

  private boundaries(previous: Point, now: number) {
    const ball = this.state, field = this.layout.field!;
    for (const goal of this.layout.goals ?? []) {
      const before = (previous.z - goal.z) * goal.direction;
      const after = (ball.z - goal.z) * goal.direction;
      if (before <= BALL_RADIUS && after > BALL_RADIUS) {
        const t = (BALL_RADIUS - before) / (after - before);
        const crossingX = previous.x + (ball.x - previous.x) * t;
        if (Math.abs(crossingX - goal.x) <= goal.width / 2 - BALL_RADIUS) {
          this.finish('goal', now, goal.id); return;
        }
      }
    }
    if (Math.abs(ball.x - field.centerX) > field.width / 2 + BALL_RADIUS
      || ball.z > field.nearZ + BALL_RADIUS || ball.z < field.farZ - BALL_RADIUS) this.finish('out', now);
  }

  private reflect(nx: number, nz: number, restitution: number) {
    const ball = this.state, inward = ball.vx * nx + ball.vz * nz;
    if (inward < 0) { ball.vx -= (1 + restitution) * inward * nx; ball.vz -= (1 + restitution) * inward * nz; }
  }

  private staticCollision() {
    const ball = this.state;
    let collided = false;
    for (const post of this.posts) {
      const dx = ball.x - post.x, dz = ball.z - post.z, distance = Math.hypot(dx, dz);
      const radius = post.radius + BALL_RADIUS;
      if (distance >= radius) continue;
      const nx = distance > 1e-8 ? dx / distance : 0, nz = distance > 1e-8 ? dz / distance : 1;
      ball.x = post.x + nx * (radius + 0.001); ball.z = post.z + nz * (radius + 0.001);
      this.reflect(nx, nz, 0.45); collided = true;
    }
    for (const goal of this.layout.goals ?? []) {
      for (const side of [-1, 1]) {
        const px = goal.x + side * (goal.width / 2 + goal.postRadius);
        const dx = ball.x - px, dz = ball.z - goal.z, distance = Math.hypot(dx, dz);
        const radius = goal.postRadius + BALL_RADIUS;
        if (distance < radius) {
          const nx = distance > 1e-8 ? dx / distance : side, nz = distance > 1e-8 ? dz / distance : 0;
          ball.x = px + nx * (radius + 0.001); ball.z = goal.z + nz * (radius + 0.001);
          this.reflect(nx, nz, 0.45); collided = true;
        }
      }
      // Back/side nets are solid for the ball too; round front posts were handled above.
      for (const [x, z, hw, hd] of goalObstacles(goal).filter((_, i) => i === 1 || i === 3 || i === 4)) {
        const dx = ball.x - x, dz = ball.z - z;
        const ox = hw + BALL_RADIUS - Math.abs(dx), oz = hd + BALL_RADIUS - Math.abs(dz);
        if (ox <= 0 || oz <= 0) continue;
        if (ox < oz) { const sign = Math.sign(dx) || 1; ball.x += sign * (ox + 0.001); this.reflect(sign, 0, 0.15); }
        else { const sign = Math.sign(dz) || -goal.direction; ball.z += sign * (oz + 0.001); this.reflect(0, sign, 0.15); }
        collided = true;
      }
    }
    return collided;
  }

  /** Sweep a legal player segment, so a 100ms movement packet cannot skip a small ball. */
  touch(player: Player, from: Point, to: Point, elapsed: number, speedLimit: number, now: number) {
    const ball = this.state;
    if (ball.phase !== 'playing' || !this.eligible(player, now) || this.ignored.has(player.id)) return;
    const dx = to.x - from.x, dz = to.z - from.z, distance = Math.hypot(dx, dz);
    if (distance < 0.005 || now - (this.touched.get(player.id) ?? -Infinity) < 150) return;
    const ux = dx / distance, uz = dz / distance;
    const rx = from.x - ball.x, rz = from.z - ball.z;
    const projection = rx * ux + rz * uz;
    const discriminant = projection * projection - (rx * rx + rz * rz - contactRadius * contactRadius);
    if (discriminant < 0) return;
    const entry = Math.max(0, -projection - Math.sqrt(discriminant));
    if (entry > distance || -projection + Math.sqrt(discriminant) < 0) return;
    const hx = from.x + ux * entry, hz = from.z + uz * entry;
    const normalLength = Math.hypot(ball.x - hx, ball.z - hz);
    let nx = normalLength > 1e-6 ? (ball.x - hx) / normalLength : ux;
    let nz = normalLength > 1e-6 ? (ball.z - hz) / normalLength : uz;
    const closing = ux * nx + uz * nz;
    if (closing < 0.05) return;
    // A foot-sized frontal contact follows the walking direction; grazing the
    // side still deflects naturally. This makes stick/keyboard dribbling usable.
    if (closing >= 0.75) { nx = ux; nz = uz; }
    const speed = Math.min(speedLimit, distance / Math.max(0.07, Math.min(0.2, elapsed)));
    const target = speed * 1.32 * closing;
    const current = ball.vx * nx + ball.vz * nz;
    // Set the normal component, not an additive kick per network packet.
    const impulse = Math.max(0, target - current);
    ball.vx += nx * impulse; ball.vz += nz * impulse;
    const total = Math.hypot(ball.vx, ball.vz);
    if (total > BALL_MAX_SPEED) { ball.vx *= BALL_MAX_SPEED / total; ball.vz *= BALL_MAX_SPEED / total; }
    this.lastTouchAt = now; this.touched.set(player.id, now); this.revision++;
    // Resolve the remainder of the swept player move toward the ball without
    // teleporting through a post or a goal line. The player itself is never pushed.
    const overlap = contactRadius - ((ball.x - to.x) * nx + (ball.z - to.z) * nz);
    if (overlap > 0) {
      const steps = Math.ceil(overlap / 0.05);
      for (let i = 0; i < steps && ball.phase === 'playing'; i++) {
        const previous = { x: ball.x, z: ball.z };
        ball.x += nx * overlap / steps; ball.z += nz * overlap / steps;
        const collided = this.staticCollision();
        this.boundaries(previous, now);
        if (collided) break;
      }
    }
  }

  step(dt: number, now: number, players: Iterable<Player>) {
    const ball = this.state;
    if (ball.phase !== 'playing') {
      if (now >= ball.resetAt!) this.reset(now, players);
      return;
    }
    if (now - this.lastTouchAt >= BALL_IDLE_MS) { this.reset(now, players); return; }
    const people = [...players].filter(player => this.eligible(player, now));
    for (const player of people) {
      if (Math.hypot(player.x - ball.x, player.z - ball.z) > contactRadius + 0.06) this.ignored.delete(player.id);
    }
    const speed = Math.hypot(ball.vx, ball.vz);
    if (speed < 0.025) {
      if (speed) { ball.vx = ball.vz = 0; this.revision++; }
      return;
    }
    const steps = Math.max(1, Math.ceil(speed * dt / 0.05));
    for (let i = 0; i < steps && ball.phase === 'playing'; i++) {
      const previous = { x: ball.x, z: ball.z };
      ball.x += ball.vx * dt / steps; ball.z += ball.vz * dt / steps;
      this.staticCollision();
      for (const player of people) {
        if (this.ignored.has(player.id)) continue;
        const dx = ball.x - player.x, dz = ball.z - player.z, length = Math.hypot(dx, dz);
        if (length >= contactRadius) continue;
        const nx = length > 1e-6 ? dx / length : 1, nz = length > 1e-6 ? dz / length : 0;
        ball.x = player.x + nx * (contactRadius + 0.001); ball.z = player.z + nz * (contactRadius + 0.001);
        this.reflect(nx, nz, 0.25);
      }
      this.staticCollision();
      this.boundaries(previous, now);
    }
    if (ball.phase === 'playing') {
      const current = Math.hypot(ball.vx, ball.vz), reduced = Math.max(0, current - BALL_FRICTION * dt);
      if (current) { ball.vx *= reduced / current; ball.vz *= reduced / current; }
    }
    this.revision++;
  }
}
