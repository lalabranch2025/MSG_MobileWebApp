import { describe, expect, it } from 'vitest';
import { Matrix4, MeshBasicMaterial, Quaternion, Vector3 } from 'three';
import { getStadium } from '../../../../shared/stadiums';
import { getStadiumAtmosphere } from '../../../../shared/stadiumAtmosphere';
import { NEAR_ATTACHMENTS } from './crowdAttachments';
import { crowdDensity, crowdTeams, dressFan, type FanLook } from './crowdOutfits';
import { nextIdle, poseGroup, poseReaction, reactionDelay, seatedPose, targetPose, type PoseInput } from './crowdPoses';
import { createRigPartGeometry, RIG_ATTACHMENT, RIG_PART_KEYS } from './crowdRigParts';
import { NearCrowdRig } from './nearCrowdRig';
import { populateCrowd, type CrowdSlot } from './npcVisibility';

const base: PoseInput = { group: 'default', reaction: 'jump', idle: 'watch', seed: 0.3, side: 1,
  moment: 'ambient', since: 0, time: 10, quiet: false, celebration: 'scarf' };

describe('fan poses', () => {
  it('sits by default and stands to cheer a home goal once its own delay has passed', () => {
    expect(targetPose(base).drop).toBeCloseTo(seatedPose().drop);
    const early = targetPose({ ...base, moment: 'goal', since: -0.1 });
    expect(early.drop).toBeCloseTo(seatedPose().drop);
    const cheer = targetPose({ ...base, moment: 'goal', since: 0.5 });
    expect(cheer.drop).toBe(0); expect(cheer.forward).toBeGreaterThan(0); expect(cheer.armP[0]).toBeGreaterThan(2.5);
  });

  it('keeps away supporters seated with their hands on their heads', () => {
    const away = targetPose({ ...base, group: 'away', reaction: 'despair', moment: 'goal', since: 1 });
    expect(away.drop).toBeCloseTo(seatedPose().drop);
    expect(away.armP[0]).toBeGreaterThan(2.4); expect(away.armR[0]).toBeLessThan(-0.8);
    const ritual = targetPose({ ...base, group: 'away', reaction: 'despair', moment: 'ritual', since: 1 });
    expect(ritual).toEqual(targetPose({ ...base, group: 'away', reaction: 'despair' }));
  });

  it('stands everyone up, away supporters too, to applaud a halftime 박터트리기 winner', () => {
    for (const fan of [base, { ...base, group: 'away' as const, reaction: 'despair' as const }, { ...base, group: 'elder' as const, reaction: 'clapStand' as const }]) {
      const pose = targetPose({ ...fan, moment: 'applause', since: 0.4 });
      expect(pose.drop).toBe(0); expect(pose.armP[0]).toBeCloseTo(1.25); expect(pose.armR[0]).toBeLessThan(-0.29);
    }
    expect(targetPose({ ...base, moment: 'applause', since: -0.1 }).drop).toBeCloseTo(seatedPose().drop);
  });

  it('raises scarves at the entrance ritual, or pennants at Old Trafford', () => {
    expect(targetPose({ ...base, group: 'ultra', reaction: 'twirl', moment: 'ritual', since: 1 }).show.heldScarf).toBe(true);
    const flag = targetPose({ ...base, group: 'ultra', reaction: 'twirl', moment: 'ritual', since: 1, celebration: 'flag' });
    expect(flag.show.pennant).toBe(true); expect(flag.show.heldScarf).toBeFalsy();
    expect(targetPose({ ...base, moment: 'ritual', since: 1 }).armP[0]).toBeGreaterThan(1);
  });

  it('shows the phone or cup only while that idle behaviour is running, and holds still in quiet mode', () => {
    expect(targetPose({ ...base, idle: 'phone' }).show.phone).toBe(true);
    expect(targetPose({ ...base, idle: 'drink' }).show.cup).toBe(true);
    expect(targetPose({ ...base, idle: 'watch' }).show).toEqual({});
    expect(targetPose({ ...base, idle: 'clap', quiet: true })).toEqual(seatedPose());
  });

  it('chooses stable idle episodes of 6-14 s and delays reactions by at most 0.6 s', () => {
    for (let episode = 0; episode < 50; episode++) {
      const next = nextIdle('bowl-left-3-20', 'elder', episode);
      expect(next).toEqual(nextIdle('bowl-left-3-20', 'elder', episode));
      expect(['watch', 'crossed', 'clap', 'talk']).toContain(next.idle);
      expect(next.seconds).toBeGreaterThanOrEqual(6); expect(next.seconds).toBeLessThanOrEqual(14);
    }
    const ids = Array.from({ length: 200 }, (_, i) => `seat-${i}`);
    const nearHome = ids.map(id => reactionDelay(id, 0)), farSide = ids.map(id => reactionDelay(id, 1));
    expect(Math.max(...nearHome, ...farSide)).toBeLessThanOrEqual(0.6);
    const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;
    expect(mean(farSide) - mean(nearHome)).toBeCloseTo(0.25, 5);
  });
});

describe('near crowd rig', () => {
  const stadium = getStadium('anfield'), seed = getStadiumAtmosphere('anfield')!.seed, teams = crowdTeams(stadium);
  const seats: CrowdSlot[] = stadium.layout.seats.filter(seat => seat.terraceId)
    .map(seat => ({ id: seat.id, seatId: seat.id, x: seat.x, y: seat.floorY ?? 0, z: seat.z, yaw: seat.yaw }));
  // Spread the sample over every stand so all seating areas (and pose groups) appear.
  const fans = populateCrowd(seats, seed, false, point => crowdDensity(point, stadium)).filter((_, i) => i % 15 === 0).slice(0, 160);
  const looks: FanLook[] = fans.map(point => dressFan(point, stadium, teams, seed));

  it('maps every phase-2 attachment except the child head (a head scale) to rig parts', () => {
    for (const key of NEAR_ATTACHMENTS) expect(key === 'kidHead' || !!RIG_ATTACHMENT[key], key).toBe(true);
    for (const key of RIG_PART_KEYS) expect(createRigPartGeometry(key).getAttribute('crowdSlot'), key).toBeDefined();
    expect(new Set(looks.map(look => poseGroup(look))).size).toBeGreaterThan(2);
    expect(looks.every(look => poseReaction(look, 0.2) !== undefined)).toBe(true);
  });

  it('allocates one instance per part (two for limbs) and hides props until a pose shows them', () => {
    const rig = new NearCrowdRig(new MeshBasicMaterial(), 160);
    rig.setFans(fans.map((point, index) => ({ index, point, look: looks[index], distance: 0.5 })), new Float32Array(fans.length).fill(1), 'scarf');
    const mesh = (key: string) => rig.group.children.find(child => child.name === 'crowd-rig-' + key) as unknown as
      { count: number; getMatrixAt(i: number, m: Matrix4): void };
    expect(mesh('torso').count).toBe(fans.length);
    expect(mesh('arm').count).toBe(fans.length * 2);
    expect(mesh('beanie').count).toBe(looks.filter(look => look.attachments.includes('beanie')).length);
    expect(mesh('heldScarf').count).toBe(looks.filter(look => look.outfit === 'scarf').length);
    rig.update(0.1, 0, { moment: 'ambient', startedAt: -Infinity, quiet: false, celebration: 'scarf' });
    const matrix = new Matrix4(), scale = new Vector3();
    mesh('torso').getMatrixAt(0, matrix); matrix.decompose(new Vector3(), new Quaternion(), scale);
    expect(scale.x).toBeGreaterThan(0.5);
    mesh('heldScarf').getMatrixAt(0, matrix);
    expect(matrix.elements.slice(0, 11).every(value => value === 0)).toBe(true);
    rig.dispose();
  });
});
