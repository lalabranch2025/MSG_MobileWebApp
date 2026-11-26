import { useThree } from '@react-three/fiber';
import { createContext, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { type BufferGeometry, CircleGeometry, DynamicDrawUsage, type InstancedMesh, Matrix4, MeshBasicMaterial } from 'three';
import type { Player } from '../../../shared/protocol';
import { teamKit, type TeamKit } from '../../../shared/teamKits';
import { avatarGeometry, avatarMaterial, codeHat } from './avatarGeometry';
import { bearHat, bearParts, useBearFile, type AvatarParts, type WornHat } from './bearModel';
import { lookOf, type Fur } from '../../../shared/avatarLook';
import { avatarFurMaterial, furView, writeFurs } from './avatarFur';
import { fanPropsFor } from '../../../shared/matchday';

/**
 * Draws every avatar with a handful of instanced meshes: one batch per kit in the room (body,
 * arm, thigh, calf; each fan's fur colour is a per-instance attribute, see avatarFur.ts), one
 * single-mesh batch per hat style and colour, plus one batch of ground shadows. Avatar.tsx still poses its joint groups as before and writes their world
 * matrices into its slots each frame, so draw calls no longer grow with the number of people
 * in the room. A hat rides on the body's matrix, so it adds one draw call, not four.
 */
export type Part = 'body' | 'arm' | 'thigh' | 'calf';
const PARTS: readonly Part[] = ['body', 'arm', 'thigh', 'calf'];
/** Instances per avatar for each part (two arms, two thighs, two calves). */
export const PER_AVATAR: Record<Part, number> = { body: 1, arm: 2, thigh: 2, calf: 2 };

export interface AvatarSlot { batch: string; index: number; shadow: number; hat?: { batch: string; index: number } }
export interface AvatarBatchRegistry {
  slots: Map<string, AvatarSlot>; batches: Map<string, Partial<Record<Part, InstancedMesh>>>; shadow?: InstancedMesh
  hats?: Map<string, InstancedMesh>
}

export const AvatarBatchContext = createContext<AvatarBatchRegistry | null>(null);

export function kitKey(kit: TeamKit) { return kit.clubId || 'neutral:' + kit.shirt; }

/**
 * Batches in first-appearance order and each player's slot within its batch; the shadow
 * slot follows the player order. Pure, so the same room always gives the same layout.
 */
export function planAvatarBatches(players: readonly { id: string; batch: string; hat?: string | null }[]) {
  const sizes = new Map<string, number>();
  const hatSizes = new Map<string, number>();
  const slots = new Map<string, AvatarSlot>();
  players.forEach((player, shadow) => {
    const index = sizes.get(player.batch) ?? 0;
    sizes.set(player.batch, index + 1);
    const slot: AvatarSlot = { batch: player.batch, index, shadow };
    if (player.hat) {
      const hatIndex = hatSizes.get(player.hat) ?? 0;
      hatSizes.set(player.hat, hatIndex + 1);
      slot.hat = { batch: player.hat, index: hatIndex };
    }
    slots.set(player.id, slot);
  });
  return { sizes, slots, hatSizes };
}

/** Room for growth without recreating meshes on every arrival. */
export function batchCapacity(count: number) { return Math.max(4, 2 ** Math.ceil(Math.log2(Math.max(1, count)))); }

const HIDDEN = new Matrix4().makeScale(0, 0, 0);
const shadowGeometry = new CircleGeometry(1, 16);
const shadowMaterial = new MeshBasicMaterial({ color: '#101b2d', transparent: true, opacity: 0.43, depthWrite: false });

function prepare(mesh: InstancedMesh, count: number) {
  mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  // Avatars move every frame; their batch is never culled as a whole.
  mesh.frustumCulled = false;
  mesh.count = count;
}

function hideAll(mesh: InstancedMesh) {
  for (let i = 0; i < mesh.instanceMatrix.count; i++) mesh.setMatrixAt(i, HIDDEN);
  mesh.instanceMatrix.needsUpdate = true;
}

function KitBatch({ id, parts, size, furs, registry }: {
  id: string; parts: AvatarParts; size: number; furs: readonly Fur[]; registry: AvatarBatchRegistry
}) {
  const refs = useRef<Partial<Record<Part, InstancedMesh>>>({});
  const capacity = batchCapacity(size);
  // This batch's own views of the shared parts, carrying its fans' fur colours.
  const views = useMemo(() => Object.fromEntries(PARTS.map(part => [part, furView(parts[part], capacity * PER_AVATAR[part])])) as Record<Part, BufferGeometry>,
    [parts, capacity]);
  useLayoutEffect(() => { for (const part of PARTS) writeFurs(views[part], furs, PER_AVATAR[part]); }, [views, furs]);
  // Re-run when the meshes are recreated (capacity or model change) as well as on resize.
  useLayoutEffect(() => {
    for (const part of PARTS) prepare(refs.current[part]!, size * PER_AVATAR[part]);
    registry.batches.set(id, refs.current);
    return () => { if (registry.batches.get(id) === refs.current) registry.batches.delete(id); };
  }, [id, size, capacity, parts, registry]);
  return <>{PARTS.map(part => <instancedMesh key={part + capacity} name={'avatar-' + part}
    ref={mesh => { if (mesh) { refs.current[part] = mesh; if (mesh.userData.capacity !== capacity) { mesh.userData.capacity = capacity; hideAll(mesh); } } }}
    args={[views[part], avatarFurMaterial, capacity * PER_AVATAR[part]]}/>)}</>;
}

function HatBatch({ id, geometry, size, registry }: { id: string; geometry: BufferGeometry; size: number; registry: AvatarBatchRegistry }) {
  const mesh = useRef<InstancedMesh>(null!);
  const capacity = batchCapacity(size);
  useLayoutEffect(() => {
    const current = mesh.current;
    prepare(current, size);
    const hats = registry.hats ??= new Map();
    hats.set(id, current);
    return () => { if (hats.get(id) === current) hats.delete(id); };
  }, [id, size, capacity, geometry, registry]);
  return <instancedMesh key={capacity} name="avatar-hat"
    ref={instance => { if (instance) { mesh.current = instance; if (instance.userData.capacity !== capacity) { instance.userData.capacity = capacity; hideAll(instance); } } }}
    args={[geometry, avatarMaterial, capacity]}/>;
}

export function AvatarBatches({ players, registry, stadiumId }: { players: readonly Player[]; registry: AvatarBatchRegistry; stadiumId: string }) {
  const file = useBearFile();
  const shadow = useRef<InstancedMesh>(null!);
  const canvas = useThree(state => state.gl.domElement);
  useEffect(() => { canvas.dataset.avatarModel = file ? 'blender' : 'code'; }, [canvas, file]);
  // One batch per kit in the room; fur colours ride along per instance.
  const kits = useMemo(() => new Map(players.map(player => {
    const kit = teamKit(player.team, player.color);
    return [player.id, { key: (file ? 'bear:' : 'code:') + kitKey(kit), kit }];
  })), [players, file]);
  // One hat batch per style and prop colours (the scarf colours of the supported club).
  const hats = useMemo(() => {
    const entries = new Map<string, { key: string; hat: WornHat; colours: { prop: string; trim: string } }>();
    for (const player of players) {
      const hat = lookOf(player).hat;
      if (hat === 'none') continue;
      const colours = fanPropsFor(player.team, stadiumId);
      entries.set(player.id, { key: (file ? 'bear:' : 'code:') + hat + ':' + colours.prop + ':' + colours.trim, hat, colours });
    }
    return entries;
  }, [players, file, stadiumId]);
  const plan = useMemo(() => planAvatarBatches(players.map(player => ({
    id: player.id, batch: kits.get(player.id)!.key, hat: hats.get(player.id)?.key ?? null,
  }))), [players, kits, hats]);
  // Each batch's fur colours in slot order.
  const furs = useMemo(() => {
    const lists = new Map<string, Fur[]>();
    for (const player of players) {
      const slot = plan.slots.get(player.id)!;
      const list = lists.get(slot.batch) ?? [];
      list[slot.index] = lookOf(player).fur;
      lists.set(slot.batch, list);
    }
    return lists;
  }, [players, plan]);
  const batches = [...plan.sizes].map(([key, size]) => {
    const { kit } = [...kits.values()].find(entry => entry.key === key)!;
    return { key, size, parts: file ? bearParts(file, kit) : avatarGeometry(kit.shirt) };
  });
  const hatBatches = [...plan.hatSizes].map(([key, size]) => {
    const { hat, colours } = [...hats.values()].find(entry => entry.key === key)!;
    return { key, size, geometry: file ? bearHat(file, hat, colours) : codeHat(hat, colours) };
  });
  const shadowCapacity = batchCapacity(players.length);
  // Slots are swapped in before the next frame, so every avatar writes to its new place.
  useLayoutEffect(() => {
    registry.slots = plan.slots;
    prepare(shadow.current, players.length);
    registry.shadow = shadow.current;
  }, [plan, players.length, shadowCapacity, registry]);
  return <group name="avatar-batches">
    {batches.map(batch => <KitBatch key={batch.key} id={batch.key} parts={batch.parts} size={batch.size} furs={furs.get(batch.key) ?? []} registry={registry}/>)}
    {hatBatches.map(batch => <HatBatch key={batch.key} id={batch.key} geometry={batch.geometry} size={batch.size} registry={registry}/>)}
    <instancedMesh key={shadowCapacity} name="avatar-shadows" ref={mesh => { if (mesh && mesh.userData.capacity !== shadowCapacity) { mesh.userData.capacity = shadowCapacity; hideAll(mesh); } if (mesh) shadow.current = mesh; }}
      args={[shadowGeometry, shadowMaterial, shadowCapacity]}/>
  </group>;
}

/** Writes one avatar's joint matrices (or hidden ones) into its slots. */
export function writeAvatar(registry: AvatarBatchRegistry | null, playerId: string, joints: Record<Part, readonly Matrix4[]> | null,
  shadow: Matrix4 | null) {
  const slot = registry?.slots.get(playerId);
  if (!registry || !slot) return;
  const meshes = registry.batches.get(slot.batch);
  if (meshes) for (const part of PARTS) {
    const mesh = meshes[part];
    if (!mesh) continue;
    for (let i = 0; i < PER_AVATAR[part]; i++) mesh.setMatrixAt(slot.index * PER_AVATAR[part] + i, joints?.[part][i] ?? HIDDEN);
    mesh.instanceMatrix.needsUpdate = true;
  }
  const hatSlot = slot.hat;
  const hat = hatSlot && registry.hats?.get(hatSlot.batch);
  if (hatSlot && hat) {
    // The hat is modelled in the body's space, so it takes the body joint's matrix.
    hat.setMatrixAt(hatSlot.index, joints?.body[0] ?? HIDDEN);
    hat.instanceMatrix.needsUpdate = true;
  }
  if (registry.shadow) {
    registry.shadow.setMatrixAt(slot.shadow, shadow ?? HIDDEN);
    registry.shadow.instanceMatrix.needsUpdate = true;
  }
}
