import { describe, expect, it } from 'vitest';
import { PLAZA_PEOPLE, plazaMoment, plazaTimelines, smoothPath } from './plazaPeople.js';
import { PLAZA_STALLS, STALL_VENDOR, stallCounter } from './plazaStalls.js';
import { MEMORY_SPOT } from './matchdayPlaces.js';
import { isWalkable } from './movement.js';
import { getStadium } from './stadiums.js';
import { getStadiumAtmosphere } from './stadiumAtmosphere.js';

const CITY_STADIUMS = ['anfield', 'tottenham', 'old-trafford', 'emirates'];
const timelines = plazaTimelines();
/** Every person's position twice a second over their whole loop. */
const samples = timelines.map(timeline => Array.from({ length: Math.ceil(timeline.seconds * 2) }, (_, i) => plazaMoment(timeline, i / 2)));

describe('plaza paths', () => {
  it('cuts corners without moving the ends', () => {
    const path = smoothPath([{ x: 0, z: 0 }, { x: 4, z: 0 }, { x: 4, z: 4 }]);
    expect(path[0]).toEqual({ x: 0, z: 0 });
    expect(path.at(-1)).toEqual({ x: 4, z: 4 });
    expect(path.length).toBeGreaterThan(3);
    // The sharp corner is gone: no point sits on it any more.
    expect(path.some(point => point.x === 4 && point.z === 0)).toBe(false);
    expect(smoothPath([{ x: 1, z: 2 }, { x: 3, z: 4 }])).toEqual([{ x: 1, z: 2 }, { x: 3, z: 4 }]);
  });

  it('starts everyone at their first stop and brings them back there', () => {
    for (const timeline of timelines) {
      const first = timeline.person.stops[0], start = plazaMoment(timeline, 0), again = plazaMoment(timeline, timeline.seconds);
      expect(start).toMatchObject({ x: first.x, z: first.z, activity: first.activity, pace: 0 });
      expect(again).toMatchObject({ x: first.x, z: first.z });
      expect(timeline.seconds).toBeGreaterThan(40);
    }
  });

  it('never jumps: a person covers at most a brisk step between samples and eases in and out of a walk', () => {
    timelines.forEach((timeline, index) => {
      const points = samples[index];
      for (let i = 1; i < points.length; i++) {
        const step = Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z);
        expect(step, timeline.person.id).toBeLessThanOrEqual(timeline.person.speed * 1.1 * 0.5 + 0.02);
      }
      const leg = timeline.legs[0];
      const leaving = plazaMoment(timeline, leg.stop.seconds + 0.1), cruising = plazaMoment(timeline, leg.stop.seconds + leg.walkSeconds / 2);
      expect(leaving.activity).toBe('walk');
      expect(leaving.pace).toBeLessThan(0.5);
      if (leg.length > 6) expect(cruising.pace).toBeGreaterThan(0.95);
    });
  });

  it('faces what each stop is about', () => {
    for (const timeline of timelines) for (const leg of timeline.legs) {
      const moment = plazaMoment(timeline, leg.startsAt + 0.5), { stop } = leg;
      const toward = { x: Math.sin(moment.yaw), z: Math.cos(moment.yaw) };
      const wanted = Math.hypot(stop.face.x - stop.x, stop.face.z - stop.z);
      expect((toward.x * (stop.face.x - stop.x) + toward.z * (stop.face.z - stop.z)) / wanted).toBeCloseTo(1);
      if (stop.activity === 'rail') expect(toward.z).toBeCloseTo(1);
    }
  });
});

describe.each(CITY_STADIUMS)('%s plaza people', id => {
  const { layout } = getStadium(id), district = layout.cityDistrict!;

  it('keep to walkable paving all the way round, clear of the pitches and the pub door', () => {
    samples.forEach((points, index) => {
      for (const point of points) {
        expect(isWalkable(point.x, point.z, layout), `${PLAZA_PEOPLE[index].id} at ${point.x.toFixed(1)},${point.z.toFixed(1)}`).toBe(true);
        expect(Math.hypot(point.x - district.pubDoor.door.x, point.z - district.pubDoor.door.z)).toBeGreaterThan(1.5);
      }
    });
  });

  it('stay out of the tunnel mouth and off the spot where a fan orders', () => {
    const { tunnel } = layout;
    samples.forEach((points, index) => {
      for (const point of points) {
        const inMouth = Math.abs(point.x - tunnel.x) < tunnel.width / 2 && point.z < 28.5;
        expect(inMouth, PLAZA_PEOPLE[index].id).toBe(false);
      }
    });
    for (const person of PLAZA_PEOPLE) for (const stop of person.stops) for (const stall of PLAZA_STALLS) {
      const counter = stallCounter(stall);
      expect(Math.hypot(stop.x - counter.x, stop.z - counter.z), person.id).toBeGreaterThan(0.9);
    }
  });

  it('walk round the staff rather than through them', () => {
    const posts = [...getStadiumAtmosphere(id)!.staff, { id: 'stall-vendor', ...STALL_VENDOR }];
    samples.forEach((points, index) => {
      for (const point of points) for (const post of posts)
        expect(Math.hypot(point.x - post.x, point.z - post.z), `${PLAZA_PEOPLE[index].id} and ${post.id}`).toBeGreaterThan(0.9);
    });
  });

  it('stand apart from each other, the staff and the photo spot', () => {
    const staff = getStadiumAtmosphere(id)!.staff;
    const stops = PLAZA_PEOPLE.flatMap(person => person.stops.map(stop => ({ ...stop, person: person.id })));
    for (const stop of stops) {
      for (const other of stops) if (other !== stop) expect(Math.hypot(stop.x - other.x, stop.z - other.z), `${stop.person} and ${other.person}`).toBeGreaterThan(0.7);
      for (const member of staff) expect(Math.hypot(stop.x - member.x, stop.z - member.z), `${stop.person} and ${member.id}`).toBeGreaterThan(1.4);
      expect(Math.hypot(stop.x - MEMORY_SPOT.x, stop.z - MEMORY_SPOT.z), stop.person).toBeGreaterThan(2.3);
    }
  });
});

describe('plaza cast', () => {
  it('has twelve people, and the four drawn in the saver setting cover the truck, the stall, a stroll and a chat', () => {
    expect(PLAZA_PEOPLE).toHaveLength(12);
    expect(new Set(PLAZA_PEOPLE.map(person => person.id)).size).toBe(12);
    const saver = [0, 3, 6, 9].map(index => PLAZA_PEOPLE[index].stops.map(stop => stop.activity));
    expect(saver[0]).toContain('queue');
    expect(saver[1]).toContain('browse');
    expect(saver.flat()).toContain('chat');
    expect(saver.flat()).toContain('rail');
  });

  it('walks the strolling pair side by side', () => {
    const [a, b] = ['stroll-pair-a', 'stroll-pair-b'].map(id => timelines.find(timeline => timeline.person.id === id)!);
    expect(a.seconds).toBeCloseTo(b.seconds, 6);
    let walking = 0;
    for (let t = 0; t < a.seconds; t += 0.5) {
      const one = plazaMoment(a, t), two = plazaMoment(b, t);
      if (one.activity !== 'walk' || two.activity !== 'walk') continue;
      walking++;
      const apart = Math.hypot(one.x - two.x, one.z - two.z);
      expect(apart).toBeGreaterThan(0.35);
      expect(apart).toBeLessThan(2.2);
    }
    expect(walking).toBeGreaterThan(60);
  });
});
