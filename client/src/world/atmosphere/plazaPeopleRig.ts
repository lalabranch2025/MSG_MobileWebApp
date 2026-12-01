import { DynamicDrawUsage, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, Quaternion, Vector3, type Material } from 'three';
import { CREW_RIG } from './crewGeometry';
import type { FanLook } from './crowdOutfits';
import type { FanPose } from './crowdPoses';
import { createRigPartGeometry, PAIRED, RIG_PART_KEYS, RIG_PARTS, rigPartsFor, type RigPartKey } from './crowdRigParts';
import { addFadeAttribute, addPaletteAttributes } from './ditherFade';
import { noNpcRaycast } from './npcGeometry';
import type { PeopleFile } from './peopleModel';

interface PartMesh {
  key: RigPartKey; mesh: InstancedMesh; fade: InstancedBufferAttribute;
  palette: readonly [InstancedBufferAttribute, InstancedBufferAttribute, InstancedBufferAttribute]; count: number;
}

const HIDDEN = new Matrix4().makeScale(0, 0, 0);

/**
 * People standing and walking in the open, drawn with the nearby crowd's jointed parts and
 * per-person colours (nearCrowdRig.ts draws the seated version). The cast is fixed when the
 * rig is built; each frame the scene hands every person a place, a heading and a pose.
 */
export class PlazaPeopleRig {
  readonly group = new Group();
  private readonly parts = new Map<RigPartKey, PartMesh>();
  private readonly people: Array<{ look: FanLook; instances: Array<{ part: PartMesh; instance: number; side: 0 | 1 }> }>;
  private fadeDirty = false;
  private readonly m = {
    root: new Matrix4(), pelvis: new Matrix4(), torso: new Matrix4(), torsoW: new Matrix4(), head: new Matrix4(), lap: new Matrix4(),
    arm: [new Matrix4(), new Matrix4()], thigh: [new Matrix4(), new Matrix4()], shin: [new Matrix4(), new Matrix4()],
    heldScarf: new Matrix4(), otherHand: new Vector3(),
    a: new Matrix4(), b: new Matrix4(), q: new Quaternion(), v: new Vector3(), s: new Vector3(), up: new Vector3(0, 1, 0),
  };

  constructor(material: Material, looks: readonly FanLook[], file?: PeopleFile | null, storyteller?: number) {
    this.group.name = 'ambient-walkers'; this.group.userData.participant = false;
    const wanted = looks.map(look => rigPartsFor(look, 'scarf'));
    if (storyteller !== undefined && !wanted[storyteller].includes('heldScarf')) wanted[storyteller].push('heldScarf');
    for (const key of RIG_PART_KEYS) {
      const users = wanted.filter(keys => keys.includes(key)).length;
      if (!users) continue;
      const size = users * (PAIRED.has(key) ? 2 : 1), geometry = createRigPartGeometry(key, file);
      const fade = addFadeAttribute(geometry, size), palette = addPaletteAttributes(geometry, size);
      const mesh = new InstancedMesh(geometry, material, size);
      mesh.frustumCulled = false; mesh.raycast = noNpcRaycast; mesh.name = `plaza-rig-${key}`;
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      this.group.add(mesh); this.parts.set(key, { key, mesh, fade, palette, count: 0 });
    }
    this.people = looks.map((look, index) => {
      const instances: Array<{ part: PartMesh; instance: number; side: 0 | 1 }> = [];
      for (const key of wanted[index]) {
        const part = this.parts.get(key)!, colours = look.palette, [a, b, c] = part.palette;
        for (const side of PAIRED.has(key) ? [0, 1] as const : [1] as const) {
          const instance = part.count++;
          a.setXYZW(instance, colours[0], colours[1], colours[2], colours[3]);
          b.setXYZW(instance, colours[4], colours[5], colours[6], colours[7]);
          c.setXYZW(instance, colours[8], colours[9], colours[10], colours[11]);
          part.mesh.setMatrixAt(instance, HIDDEN);
          instances.push({ part, instance, side });
        }
      }
      return { look, instances };
    });
  }

  get count() { return this.people.length; }

  /** Places one person: feet on `y`, facing `yaw`, in `pose`; `fade` 1 is solid and 0 is gone. */
  set(index: number, x: number, y: number, z: number, yaw: number, p: FanPose, fade: number, scarfLift = 0) {
    const person = this.people[index], { look } = person, m = this.m;
    const scale = 0.96 * look.height, width = look.width / look.height, kid = look.outfit === 'kid' ? 1.15 : 1;
    m.q.setFromAxisAngle(m.up, yaw);
    m.root.compose(m.v.set(x, y, z), m.q, m.s.setScalar(scale));
    m.pelvis.multiplyMatrices(m.root, m.a.makeTranslation(0, CREW_RIG.hipY - p.drop + p.lift, 0));
    m.torso.multiplyMatrices(m.pelvis, m.a.makeRotationY(p.twist)).multiply(m.b.makeRotationX(p.lean));
    m.torsoW.multiplyMatrices(m.torso, m.a.makeScale(width, 1, width));
    m.head.multiplyMatrices(m.torso, m.a.makeTranslation(0, 0.49, 0)).multiply(m.b.makeRotationY(p.headYaw))
      .multiply(m.a.makeRotationX(p.headPitch)).multiply(m.b.makeScale(kid, kid, kid));
    m.lap.multiplyMatrices(m.pelvis, m.a.makeRotationX(-(p.thighP[0] + p.thighP[1]) / 2));
    for (let side = 0; side < 2; side++) {
      const sign = side ? 1 : -1;
      m.arm[side].multiplyMatrices(m.torso, m.a.makeTranslation(sign * CREW_RIG.shoulderX * width, CREW_RIG.shoulderY + 0.28 * scarfLift, 0))
        .multiply(m.b.makeRotationX(-p.armP[side])).multiply(m.a.makeRotationZ(sign * p.armR[side]));
      m.thigh[side].multiplyMatrices(m.pelvis, m.a.makeTranslation(sign * CREW_RIG.hipX, 0, 0)).multiply(m.b.makeRotationX(-p.thighP[side]));
      m.shin[side].multiplyMatrices(m.thigh[side], m.a.makeTranslation(0, -CREW_RIG.thigh, 0)).multiply(m.b.makeRotationX(p.knee[side]));
    }
    if (p.show.heldScarf) {
      // The existing cloth is authored 1.08 m above the hip. Keep its centre between
      // the two hands throughout the lift, including while their poses are easing.
      m.v.set(0, -0.44, 0.005).applyMatrix4(m.arm[0]);
      m.otherHand.set(0, -0.44, 0.005).applyMatrix4(m.arm[1]);
      m.heldScarf.copy(m.torso).setPosition(m.v.lerp(m.otherHand, 0.5)).multiply(m.a.makeTranslation(0, -1.08, -0.12));
    }
    for (const { part, instance, side } of person.instances) {
      const key = part.key;
      const hidden = fade <= 0 || (key === 'phone' && !p.show.phone) || (key === 'cup' && !p.show.cup)
        || (key === 'heldScarf' && !p.show.heldScarf) || (key === 'pennant' && !p.show.pennant);
      if (part.fade.getX(instance) !== fade) { part.fade.setX(instance, fade); this.fadeDirty = true; }
      if (hidden) { part.mesh.setMatrixAt(instance, HIDDEN); continue; }
      const frame = RIG_PARTS[key].frame;
      part.mesh.setMatrixAt(instance, key === 'heldScarf' ? m.heldScarf : frame === 'arm' ? m.arm[side] : frame === 'armR' ? m.arm[1] : frame === 'thigh' ? m.thigh[side]
        : frame === 'shin' ? m.shin[side] : m[frame]);
    }
  }

  /** Sends this frame's places to the GPU. */
  commit() {
    for (const part of this.parts.values()) {
      part.mesh.instanceMatrix.needsUpdate = true;
      if (this.fadeDirty) part.fade.needsUpdate = true;
    }
    this.fadeDirty = false;
  }

  dispose() { for (const part of this.parts.values()) part.mesh.geometry.dispose(); }
}
