import { describe, expect, it } from 'vitest';
import { BALL_IDLE_MS, BALL_MAX_SPEED, BALL_RADIUS, RoomFootball } from './football.js';
import { getStadium } from './stadiums.js';
import type { Player } from './protocol.js';
import { isWalkable, moveWithinWorld } from './movement.js';

const layout = getStadium('anfield').layout, field = layout.field!;
function player(x = field.centerX, z = field.centerZ + 0.8, id = 'p'): Player {
  return { id, participantId: id, x, z, yaw: Math.PI, nickname: id, color: '#fff', jumpAt: null, seatId: null, emote: null, emoteAt: 0 };
}
function advance(ball: RoomFootball, seconds: number, now = 1000, people: Player[] = []) {
  for (let i = 0; i < Math.ceil(seconds * 60); i++) ball.step(1 / 60, now + i * 1000 / 60, people);
}

describe('shared room football', () => {
  it('uses actual contact direction and walking/sprinting speed, then rolls to rest', () => {
    const walk = new RoomFootball(layout, 0), run = new RoomFootball(layout, 0);
    const p = player();
    walk.touch(p, p, { x: p.x, z: p.z - 0.42 }, 0.1, 4.2, 1000);
    run.touch(p, p, { x: p.x, z: p.z - 0.72 }, 0.1, 7.2, 1000);
    expect(walk.state.vz).toBeCloseTo(-5.544);
    expect(run.state.vz).toBeCloseTo(-9.504);
    expect(walk.state.vx).toBe(0);
    advance(walk, 10); advance(run, 10);
    expect(run.state.z).toBeLessThan(walk.state.z - 15);
    expect(walk.state.vz).toBe(0); expect(run.state.vz).toBe(0);
    expect(walk.lastTouchAt).toBe(1000);
  });
  it('does not react to turning, distant walking, seated or jumping players', () => {
    const ball = new RoomFootball(layout, 100);
    for (const p of [player(), { ...player(), seatId: 'seat' }, { ...player(), jumpAt: 950 }]) {
      const to = p.seatId || p.jumpAt ? { x: p.x, z: p.z - 0.72 } : p;
      ball.touch(p, p, to, 0.1, 7.2, 1000);
    }
    const far = player(field.centerX + 5);
    ball.touch(far, far, { x: far.x, z: far.z - 0.72 }, 0.1, 7.2, 1000);
    expect(ball.state.vz).toBe(0); expect(ball.lastTouchAt).toBe(100);
  });
  it('detects a swept contact and sends an oblique hit away from the contact point', () => {
    const ball = new RoomFootball(layout, 0), p = player(field.centerX - 0.45);
    ball.touch(p, p, { x: p.x, z: p.z - 1.4 }, 0.2, 7.2, 1000);
    expect(ball.state.vx).toBeGreaterThan(0); expect(ball.state.vz).toBeLessThan(0);
    expect(ball.lastTouchAt).toBe(1000);
  });
  it('does not accumulate packet-based impulses and bounds simultaneous kicks', () => {
    const ball = new RoomFootball(layout, 0), p = player();
    ball.touch(p, p, { x: p.x, z: p.z - 0.42 }, 0.1, 4.2, 1000);
    const speed = Math.hypot(ball.state.vx, ball.state.vz);
    for (let i = 0; i < 100; i++) ball.touch(p, p, { x: p.x, z: p.z - 0.42 }, 0.1, 4.2, 1000 + i);
    expect(Math.hypot(ball.state.vx, ball.state.vz)).toBe(speed);
    const other = player(ball.state.x - 0.7, ball.state.z, 'other');
    ball.touch(other, other, { x: other.x + 0.72, z: other.z }, 0.1, 7.2, 1200);
    expect(Math.hypot(ball.state.vx, ball.state.vz)).toBeLessThanOrEqual(BALL_MAX_SPEED);
  });
  it('allows a slightly off-centre runner to keep dribbling in their movement direction', () => {
    const ball = new RoomFootball(layout, 0), p = player(field.centerX + 0.23, field.centerZ + 1.3);
    for (let i = 1; i <= 120 && ball.state.phase === 'playing'; i++) {
      const to = { x: p.x, z: p.z - 0.72 };
      ball.touch(p, p, to, 0.1, 7.2, i * 100);
      Object.assign(p, to);
      for (let n = 0; n < 6; n++) ball.step(1 / 60, i * 100 + n * 1000 / 60, [p]);
    }
    expect(ball.state.phase).toBe('goal'); expect(ball.state.goalId).toBe('far');
  });
  it.each(['near', 'far'])('counts the whole ball entering %s once and resets after two seconds', id => {
    const ball = new RoomFootball(layout, 0), goal = layout.goals!.find(g => g.id === id)!;
    Object.assign(ball.state, { x: goal.x, z: goal.z - goal.direction * 0.3, vz: goal.direction * 6 });
    advance(ball, 0.2, 1000);
    expect(ball.state.phase).toBe('goal'); expect(ball.state.goalId).toBe(id);
    expect((ball.state.z - goal.z) * goal.direction).toBeGreaterThan(BALL_RADIUS);
    const resetAt = ball.state.resetAt!;
    ball.step(1 / 60, resetAt - 1, []); expect(ball.state.phase).toBe('goal');
    ball.step(1 / 60, resetAt, []);
    expect(ball.state).toMatchObject({ x: field.centerX, z: field.centerZ, vx: 0, vz: 0, phase: 'playing', resetId: 1, goalId: null });
  });
  it('bounces off a post at maximum speed without tunnelling or scoring', () => {
    const goal = layout.goals![0], ball = new RoomFootball(layout, 0);
    Object.assign(ball.state, { x: goal.x + goal.width / 2 + goal.postRadius, z: goal.z - 0.4, vz: 12 });
    advance(ball, 0.1);
    expect(ball.state.phase).toBe('playing'); expect(ball.state.vz).toBeLessThan(0);
  });
  it('requires the whole ball outside, distinguishes a miss, and restores after three seconds', () => {
    const ball = new RoomFootball(layout, 0);
    Object.assign(ball.state, { x: field.centerX + field.width / 2 + 0.1, vx: 1 });
    ball.step(1 / 60, 1000, []); expect(ball.state.phase).toBe('playing');
    advance(ball, 0.2, 1017); expect(ball.state.phase).toBe('out');
    const resetAt = ball.state.resetAt!;
    ball.step(1 / 60, resetAt - 1, []); expect(ball.state.phase).toBe('out');
    ball.step(1 / 60, resetAt, []); expect(ball.state.x).toBe(field.centerX);
    Object.assign(ball.state, { x: field.centerX + 8, z: field.nearZ - 0.3, vz: 6 });
    advance(ball, 0.2, resetAt + 1); expect(ball.state.phase).toBe('out'); expect(ball.state.goalId).toBeNull();
  });
  it('uses last active touch for exactly five minutes, even if the ball still moves', () => {
    const ball = new RoomFootball(layout, 0), p = player();
    ball.touch(p, p, { x: p.x, z: p.z - 0.42 }, 0.1, 4.2, 1000);
    ball.step(1 / 60, 1000 + BALL_IDLE_MS - 1, []); expect(ball.state.resetId).toBe(0);
    ball.step(1 / 60, 1000 + BALL_IDLE_MS, []);
    expect(ball.state).toMatchObject({ x: field.centerX, z: field.centerZ, vx: 0, vz: 0, resetId: 1 });
  });
  it('a new touch restarts idle time, passive rebounds do not', () => {
    const ball = new RoomFootball(layout, 0), p = player();
    ball.touch(p, p, { x: p.x, z: p.z - 0.42 }, 0.1, 4.2, 200_000);
    const defender = player(ball.state.x, ball.state.z - 0.6, 'defender');
    advance(ball, 0.1, 200_001, [defender]);
    expect(ball.state.vz).toBeGreaterThan(0); expect(ball.lastTouchAt).toBe(200_000);
    ball.step(1 / 60, 300_000, []); expect(ball.state.resetId).toBe(0);
    ball.step(1 / 60, 500_000, []); expect(ball.state.resetId).toBe(1);
  });
  it('does not bounce off a player occupying the reset position until they leave it', () => {
    const ball = new RoomFootball(layout, 0), p = player(field.centerX, field.centerZ);
    ball.step(1 / 60, BALL_IDLE_MS, [p]);
    ball.touch(p, p, { x: p.x, z: p.z - 0.4 }, 0.1, 4.2, BALL_IDLE_MS + 100);
    expect(ball.state.vz).toBe(0);
    p.z += 0.8; ball.step(1 / 60, BALL_IDLE_MS + 200, [p]);
    ball.touch(p, p, { x: p.x, z: p.z - 0.42 }, 0.1, 4.2, BALL_IDLE_MS + 300);
    expect(ball.state.vz).toBeLessThan(0);
  });
  it.each(['anfield', 'tottenham'])('%s nets block back/side approaches while the front remains open', id => {
    const stadium = getStadium(id);
    for (const g of stadium.layout.goals!) {
      expect(isWalkable(g.x, g.z + g.direction, stadium.layout)).toBe(true);
      const front = moveWithinWorld(g.x, g.z - g.direction, 0, g.direction * 2, stadium.layout);
      expect(front.z).toBeCloseTo(g.z + g.direction);
      const back = moveWithinWorld(g.x, g.z + g.direction * (g.depth + 1), 0, -g.direction * 2, stadium.layout);
      expect((back.z - g.z) * g.direction).toBeGreaterThan(g.depth);
      for (const side of [-1, 1]) {
        const lateral = moveWithinWorld(g.x + side * 5, g.z + g.direction, -side * 3, 0, stadium.layout);
        expect(Math.abs(lateral.x - g.x)).toBeGreaterThan(g.width / 2);
      }
    }
  });

  it('bounces off extra posts while they are set, and can be parked out of the way', () => {
    const post = { x: field.centerX, z: field.centerZ - 3, radius: 0.3 };
    const kicked = (posts: typeof post[]) => {
      const ball = new RoomFootball(layout, 0);
      ball.setPosts(posts);
      ball.state.vz = -6;
      advance(ball, 1);
      return ball;
    };
    // With the post the ball comes back; without it, it rolls on past.
    expect(kicked([post]).state.z).toBeGreaterThan(post.z);
    expect(kicked([]).state.z).toBeLessThan(post.z - 1);
    const ball = new RoomFootball(layout, 0);
    ball.state.vx = 3;
    const resetId = ball.state.resetId;
    ball.park({ x: field.centerX + 4, z: field.centerZ - 16 }, 500, []);
    expect(ball.state).toMatchObject({ x: field.centerX + 4, z: field.centerZ - 16, vx: 0, vz: 0, phase: 'playing', resetId: resetId + 1 });
    expect(ball.lastTouchAt).toBe(500);
  });
});
