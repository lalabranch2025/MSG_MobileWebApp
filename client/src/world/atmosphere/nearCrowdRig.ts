import { DynamicDrawUsage, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, Quaternion, Vector3, type Material } from 'three';
import { mixedHash } from '../../../../shared/stadiumAtmosphere';
import { CREW_RIG } from './crewGeometry';
import type { FanLook } from './crowdOutfits';
import { blendPose, nextIdle, poseGroup, poseReaction, reactionDelay, seatedPose, targetPose,
  type FanPose, type Group as PoseGroup, type Idle, type Reaction } from './crowdPoses';
import { createRigPartGeometry, PAIRED, RIG_ATTACHMENT, RIG_PART_KEYS, RIG_PARTS, type RigPartKey } from './crowdRigParts';
import { addFadeAttribute, addPaletteAttributes } from './ditherFade';
import type { MatchReaction } from './matchReaction';
import { noNpcRaycast } from './npcGeometry';
import type { CrowdSlot } from './npcVisibility';

interface PartMesh {
  key: RigPartKey; mesh: InstancedMesh; fade: InstancedBufferAttribute;
  palette: readonly [InstancedBufferAttribute, InstancedBufferAttribute, InstancedBufferAttribute]; count: number;
}
interface RigFan {
  index: number; point: CrowdSlot; look: FanLook; group: PoseGroup; reaction: Reaction; seed: number; side: 1 | -1;
  delay: number; pose: FanPose; idle: Idle; idleUntil: number; episode: number;
  instances: Array<{ part: PartMesh; instance: number; side: 0 | 1 }>;
}
export interface RigEntry { index: number; point: CrowdSlot; look: FanLook; distance: number }
export interface RigMoment { moment: MatchReaction; startedAt: number; quiet: boolean; celebration: 'scarf' | 'flag' }

const HIDDEN = new Matrix4().makeScale(0, 0, 0);
/** Seated fans are lifted when scaled down so their thighs stay on the chair. */
const SEAT_PIVOT = 0.48;

/**
 * Nearby fans as jointed, instanced parts: one InstancedMesh per part for the whole
 * near layer, so the draw-call count does not depend on how many fans are close.
 * Poses come from `crowdPoses`; colours, fade and body size from the fan's look.
 */
export class NearCrowdRig {
  readonly group = new Group();
  private readonly parts = new Map<RigPartKey, PartMesh>();
  private fans: RigFan[] = [];
  private byIndex = new Map<number, RigFan>();
  private elapsed = 1;
  private fadeDirty = false;
  private readonly m = {
    root: new Matrix4(), pelvis: new Matrix4(), torso: new Matrix4(), torsoW: new Matrix4(), head: new Matrix4(), lap: new Matrix4(),
    arm: [new Matrix4(), new Matrix4()], thigh: [new Matrix4(), new Matrix4()], shin: [new Matrix4(), new Matrix4()],
    a: new Matrix4(), b: new Matrix4(), q: new Quaternion(), v: new Vector3(), s: new Vector3(), up: new Vector3(0, 1, 0),
  };

  constructor(material: Material, capacity: number) {
    this.group.name = 'near-crowd-rig';
    for (const key of RIG_PART_KEYS) {
      const size = Math.max(1, capacity * (PAIRED.has(key) ? 2 : 1)), geometry = createRigPartGeometry(key);
      const fade = addFadeAttribute(geometry, size), palette = addPaletteAttributes(geometry, size);
      const mesh = new InstancedMesh(geometry, material, size);
      mesh.count = 0; mesh.frustumCulled = false; mesh.raycast = noNpcRaycast; mesh.name = `crowd-rig-${key}`;
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      this.group.add(mesh); this.parts.set(key, { key, mesh, fade, palette, count: 0 });
    }
  }

  /** Rebuilds instance slots for the current near layer; fans that stay near keep their pose and idle. */
  setFans(entries: readonly RigEntry[], fades: Float32Array, celebration: 'scarf' | 'flag') {
    for (const part of this.parts.values()) part.count = 0;
    this.fans = entries.map(({ index, point, look, distance }) => {
      const old = this.byIndex.get(index), seed = mixedHash(point.id, 2100);
      const fan: RigFan = old ? { ...old, instances: [] } : {
        index, point, look, group: poseGroup(look), reaction: poseReaction(look, seed), seed, side: seed < 0.5 ? -1 : 1,
        delay: reactionDelay(point.id, distance), pose: seatedPose(), idle: 'watch', idleUntil: 0, episode: Math.floor(seed * 997), instances: [],
      };
      const keys: RigPartKey[] = ['torso', 'head', 'arm', 'thigh', 'shin', 'phone', 'cup',
        ...look.attachments.flatMap(key => RIG_ATTACHMENT[key] ?? [])];
      if (look.outfit === 'scarf') keys.push(celebration === 'flag' ? 'pennant' : 'heldScarf');
      for (const key of keys) {
        const part = this.parts.get(key)!;
        for (const side of PAIRED.has(key) ? [0, 1] as const : [1] as const) {
          const instance = part.count++, colours = look.palette, [a, b, c] = part.palette;
          a.setXYZW(instance, colours[0], colours[1], colours[2], colours[3]);
          b.setXYZW(instance, colours[4], colours[5], colours[6], colours[7]);
          c.setXYZW(instance, colours[8], colours[9], colours[10], colours[11]);
          part.fade.setX(instance, fades[index]);
          fan.instances.push({ part, instance, side });
        }
      }
      return fan;
    });
    this.byIndex = new Map(this.fans.map(fan => [fan.index, fan]));
    for (const part of this.parts.values()) {
      part.mesh.count = part.count;
      for (const attribute of [...part.palette, part.fade]) attribute.needsUpdate = true;
    }
    this.elapsed = 1;
  }

  writeFade(index: number, value: number) {
    const fan = this.byIndex.get(index);
    if (!fan) return;
    for (const { part, instance } of fan.instances) part.fade.setX(instance, value);
    this.fadeDirty = true;
  }

  get count() { return this.fans.length; }

  update(delta: number, time: number, { moment, startedAt, quiet, celebration }: RigMoment) {
    if (this.fadeDirty) { for (const part of this.parts.values()) part.fade.needsUpdate = true; this.fadeDirty = false; }
    this.elapsed += delta;
    // Idle motion is slow; 30 updates a second suffice, celebrations get 60.
    if (this.elapsed < (moment === 'ambient' ? 1 / 30 : 1 / 60) || !this.fans.length) return;
    const dt = Math.min(this.elapsed, 0.2), ease = 1 - Math.exp(-dt * 7), m = this.m;
    this.elapsed = 0;
    for (const fan of this.fans) {
      if (time >= fan.idleUntil) {
        const next = nextIdle(fan.point.id, fan.group, fan.episode++);
        fan.idle = next.idle; fan.idleUntil = time + next.seconds;
      }
      blendPose(fan.pose, targetPose({ group: fan.group, reaction: fan.reaction, idle: fan.idle, seed: fan.seed, side: fan.side,
        moment, since: time - startedAt - fan.delay, time, quiet, celebration }), ease);
      const p = fan.pose, look = fan.look, { x, y, z, yaw } = fan.point;
      const scale = 0.96 * look.height, width = look.width / look.height, kid = look.outfit === 'kid';
      m.q.setFromAxisAngle(m.up, yaw);
      m.root.compose(m.v.set(x + Math.sin(yaw) * p.forward, y + SEAT_PIVOT * (1 - look.height) + p.lift, z + Math.cos(yaw) * p.forward),
        m.q, m.s.setScalar(scale));
      m.pelvis.multiplyMatrices(m.root, m.a.makeTranslation(0, CREW_RIG.hipY - p.drop, 0));
      m.torso.multiplyMatrices(m.pelvis, m.a.makeRotationY(p.twist)).multiply(m.b.makeRotationX(p.lean));
      m.torsoW.multiplyMatrices(m.torso, m.a.makeScale(width, 1, width));
      m.head.multiplyMatrices(m.torso, m.a.makeTranslation(0, 0.49, 0)).multiply(m.b.makeRotationY(p.headYaw))
        .multiply(m.a.makeRotationX(p.headPitch)).multiply(m.b.makeScale(kid ? 1.15 : 1, kid ? 1.15 : 1, kid ? 1.15 : 1));
      m.lap.multiplyMatrices(m.pelvis, m.a.makeRotationX(-(p.thighP[0] + p.thighP[1]) / 2));
      for (let side = 0; side < 2; side++) {
        const sign = side ? 1 : -1;
        m.arm[side].multiplyMatrices(m.torso, m.a.makeTranslation(sign * CREW_RIG.shoulderX * width, CREW_RIG.shoulderY, 0))
          .multiply(m.b.makeRotationX(-p.armP[side])).multiply(m.a.makeRotationZ(sign * p.armR[side]));
        m.thigh[side].multiplyMatrices(m.pelvis, m.a.makeTranslation(sign * CREW_RIG.hipX, 0, 0)).multiply(m.b.makeRotationX(-p.thighP[side]));
        m.shin[side].multiplyMatrices(m.thigh[side], m.a.makeTranslation(0, -CREW_RIG.thigh, 0)).multiply(m.b.makeRotationX(p.knee[side]));
      }
      for (const { part, instance, side } of fan.instances) {
        const key = part.key;
        const hidden = (key === 'phone' && !p.show.phone) || (key === 'cup' && !p.show.cup)
          || (key === 'heldScarf' && !p.show.heldScarf) || (key === 'pennant' && !p.show.pennant);
        if (hidden) { part.mesh.setMatrixAt(instance, HIDDEN); continue; }
        const frame = RIG_PARTS[key].frame;
        part.mesh.setMatrixAt(instance, frame === 'arm' ? m.arm[side] : frame === 'armR' ? m.arm[1] : frame === 'thigh' ? m.thigh[side]
          : frame === 'shin' ? m.shin[side] : m[frame]);
      }
    }
    for (const part of this.parts.values()) if (part.count) part.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose() { for (const part of this.parts.values()) part.mesh.geometry.dispose(); }
}
