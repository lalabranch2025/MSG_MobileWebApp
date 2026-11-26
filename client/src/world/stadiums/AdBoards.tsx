import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, type RefObject } from 'react';
import {
  BufferAttribute, BufferGeometry, Color, DoubleSide, MeshBasicMaterial, ShaderMaterial, Vector2, Vector3, Vector4, WebGLRenderTarget, type Mesh,
} from 'three';
import type { MatchDefinition } from '../../../../shared/match';
import type { MatchdayPhase } from '../../../../shared/matchday';
import type { Player, Pose } from '../../../../shared/protocol';
import type { StadiumDefinition, StadiumField } from '../../../../shared/stadiums';
import {
  AD_BOARD, adBoardModules, cameraCarpets, carpetViewpoint, plazaBillboard, upperBandModules,
  type AdModule, type BandModule, type BillboardModule, type CarpetModule,
} from './adBoardLayout';
import { AD_CAMPAIGNS } from './adCampaigns';
import { AD_CREATIVES, AD_TILE, adRowHeight, createAdAtlas } from './adCreatives';
import { AD_SLOTS, adPlaylist, adSchedule, surfaceOffset, takeoverCreative } from './adSchedule';
import { adExposureLedger, countSurfacePixels, EXPOSURE_SAMPLE_MS, PROBE_SIZE, SURFACE_ID_STEP, type ExposureReading } from './adExposure';
import { getUpperTierFascia } from './decorativeStands';

const MAX_PEOPLE = 24;
const HOUSING = new Color('#14181e');

/**
 * Every LED surface in one mesh: the pitch-side modules and the plaza billboard (an LED face
 * in front of a dark housing) and the upper-tier ribbon panels (a face on the existing fascia
 * housing). `adPass` marks the faces people walk through; the ribbon and billboard never open.
 */
function buildBoards(field: StadiumField, bands: readonly BandModule[], billboard: BillboardModule | null,
  carpets: readonly CarpetModule[]) {
  const positions: number[] = [], colors: number[] = [], uvs: number[] = [], faces: number[] = [], lengths: number[] = [];
  // adSlot is the surface index in AD_SLOTS (0 pitch, 1 upper, 2 plaza, 3 floor): each keeps its own rotation.
  const passes: number[] = [], slots: number[] = [];
  for (const band of bands) {
    const along = new Vector3(Math.cos(band.yaw), 0, -Math.sin(band.yaw));
    const half = band.length / 2, origin = new Vector3(band.x, band.y, band.z);
    const corner = (a: number, b: number) => origin.clone().addScaledVector(along, a).setY(band.y + b);
    const corners = [corner(-half, 0), corner(half, 0), corner(half, band.height), corner(-half, band.height)];
    const uv = [[0, 0], [1, 0], [1, 1], [0, 1]];
    for (const index of [0, 1, 2, 0, 2, 3]) {
      const p = corners[index];
      positions.push(p.x, p.y, p.z); colors.push(1, 1, 1);
      uvs.push(...uv[index]); faces.push(1); lengths.push(band.length); passes.push(0); slots.push(1);
    }
  }
  function housedBoard(module: AdModule, spec: { base: number; height: number; depth: number; tilt: number }, slot: number, pass: number) {
    const { base, height, depth, tilt } = spec;
    const up = Math.cos(tilt), lean = Math.sin(tilt);
    const normal = new Vector3(Math.sin(module.yaw), 0, Math.cos(module.yaw));
    const along = new Vector3(Math.cos(module.yaw), 0, -Math.sin(module.yaw));
    // a: along the board from its centre; b: up the leaning face; c: back into the housing.
    const point = (a: number, b: number, c: number) => new Vector3(module.x, base, module.z)
      .addScaledVector(along, a).addScaledVector(normal, -b * lean - c).setY(base + b * up);
    function quad(corners: Vector3[], face: number, uv: number[][] = [[0, 0], [1, 0], [1, 1], [0, 1]]) {
      for (const index of [0, 1, 2, 0, 2, 3]) {
        const p = corners[index];
        positions.push(p.x, p.y, p.z);
        const color = face ? [1, 1, 1] : [HOUSING.r, HOUSING.g, HOUSING.b];
        colors.push(...color);
        uvs.push(...uv[index]); faces.push(face); lengths.push(module.length); passes.push(pass); slots.push(slot);
      }
    }
    const half = module.length / 2;
    const box = (a0: number, a1: number, b0: number, b1: number, c: number) =>
      [point(a0, b0, c), point(a1, b0, c), point(a1, b1, c), point(a0, b1, c)];
    quad(box(-half, half, 0, height, 0), 0);
    // The LED face sits 5 mm proud of the housing front so the two never flicker.
    quad(box(-half + 0.04, half - 0.04, 0.09, height - 0.05, -0.005), 1);
    quad(box(-half, half, 0, height, depth), 0);
    quad([point(-half, height, 0), point(half, height, 0), point(half, height, depth), point(-half, height, depth)], 0);
    for (const end of [-half, half]) quad([point(end, 0, 0), point(end, 0, depth), point(end, height, depth), point(end, height, 0)], 0);
    // The underside is seen from below on the raised billboard.
    quad([point(-half, 0, depth), point(half, 0, depth), point(half, 0, 0), point(-half, 0, 0)], 0);
  }
  for (const module of adBoardModules(field)) housedBoard(module, AD_BOARD, 0, 1);
  if (billboard) housedBoard(billboard, { base: billboard.base, height: billboard.height, depth: 0.22, tilt: 0 }, 2, 0);
  // adQ is 1 everywhere except the camera carpets, whose uv is projective (uv·q, divided by q per pixel).
  const qs = new Array<number>(positions.length / 3).fill(1);
  for (const carpet of carpets) {
    const uv = [[0, 0], [1, 0], [1, 1], [0, 1]];
    for (const index of [0, 1, 2, 0, 2, 3]) {
      const p = carpet.corners[index], q = carpet.q[index];
      positions.push(p.x, p.y, p.z); colors.push(1, 1, 1);
      uvs.push(uv[index][0] * q, uv[index][1] * q); qs.push(q);
      faces.push(1); lengths.push(carpet.length); passes.push(0); slots.push(3);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3));
  geometry.setAttribute('adUv', new BufferAttribute(new Float32Array(uvs), 2));
  geometry.setAttribute('adFace', new BufferAttribute(new Float32Array(faces), 1));
  geometry.setAttribute('adLength', new BufferAttribute(new Float32Array(lengths), 1));
  geometry.setAttribute('adPass', new BufferAttribute(new Float32Array(passes), 1));
  geometry.setAttribute('adSlot', new BufferAttribute(new Float32Array(slots), 1));
  geometry.setAttribute('adQ', new BufferAttribute(new Float32Array(qs), 1));
  geometry.computeBoundingSphere();
  return geometry;
}

function createBoardMaterial(atlas: ReturnType<typeof createAdAtlas>) {
  const uniforms = {
    adAtlas: { value: atlas.texture }, adRows: { value: atlas.rows },
    // x: pitch-side boards, y: upper-tier ribbon, z: plaza billboard (AD_SLOTS order).
    adCurrent: { value: new Vector4() }, adNext: { value: new Vector4() }, adProgress: { value: new Vector4(1, 1, 1, 1) },
    adPeople: { value: Array.from({ length: MAX_PEOPLE }, () => new Vector2(1e5, 1e5)) }, adPeopleCount: { value: 0 },
  };
  const material = new MeshBasicMaterial({ vertexColors: true, toneMapped: false, side: DoubleSide });
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
attribute vec2 adUv; attribute float adFace; attribute float adLength; attribute float adPass; attribute float adSlot; attribute float adQ;
varying vec2 vAdUv; varying float vAdFace; varying float vAdLength; varying float vAdPass; varying float vAdSlot; varying float vAdQ; varying vec3 vAdWorld;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vAdUv = adUv; vAdFace = adFace; vAdLength = adLength; vAdPass = adPass; vAdSlot = adSlot; vAdQ = adQ; vAdWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
uniform sampler2D adAtlas; uniform float adRows; uniform vec4 adCurrent, adNext, adProgress;
uniform vec2 adPeople[${MAX_PEOPLE}]; uniform int adPeopleCount;
varying vec2 vAdUv; varying float vAdFace; varying float vAdLength; varying float vAdPass; varying float vAdSlot; varying float vAdQ; varying vec3 vAdWorld;
float adBayer(vec2 pixel) {
  const float matrix[16] = float[16](0.0, 8.0, 2.0, 10.0, 12.0, 4.0, 14.0, 6.0, 3.0, 11.0, 1.0, 9.0, 15.0, 7.0, 13.0, 5.0);
  ivec2 cell = ivec2(mod(pixel, 4.0));
  return (matrix[cell.x + cell.y * 4] + 0.5) / 16.0;
}
vec3 adTile(float row, vec2 uv) {
  float fromTop = row * ${adRowHeight.toFixed(1)} + ${AD_TILE.pad.toFixed(1)} + (1.0 - uv.y) * ${AD_TILE.height.toFixed(1)};
  return texture(adAtlas, vec2(uv.x, 1.0 - fromTop / (adRows * ${adRowHeight.toFixed(1)}))).rgb;
}`)
      // People walk through the pitch-side boards: a dithered gap opens around each of them.
      // The upper ribbon is out of reach, so people on the stands below never cut it.
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
for (int i = 0; i < ${MAX_PEOPLE}; i++) {
  if (i >= adPeopleCount || vAdPass < 0.5) break;
  float keep = smoothstep(0.34, 0.52, distance(vAdWorld.xz, adPeople[i]));
  if (keep < 1.0 && keep <= adBayer(gl_FragCoord.xy)) discard;
}`)
      // Both rows and the dot grid are sampled outside any branch, so mipmap derivatives stay valid.
      .replace('#include <color_fragment>', `#include <color_fragment>
// The current advert slides down as the next one drops in from above; each surface has its own rows.
vec4 surface = vec4(step(vAdSlot, 0.5), step(0.5, vAdSlot) * step(vAdSlot, 1.5), step(1.5, vAdSlot) * step(vAdSlot, 2.5), step(2.5, vAdSlot));
// Carpet uv is projective; every other face has q = 1.
vec2 adUvP = vAdUv / vAdQ;
float shifted = adUvP.y + dot(adProgress, surface);
vec3 current = adTile(dot(adCurrent, surface), vec2(adUvP.x, min(shifted, 1.0)));
vec3 next = adTile(dot(adNext, surface), vec2(adUvP.x, max(shifted - 1.0, 0.0)));
vec3 led = mix(current, next, step(1.0, shifted));
// A fine LED dot grid that fades out with distance, before it can shimmer.
float columns = adUvP.x * vAdLength * 36.0;
vec2 cell = fract(vec2(columns, adUvP.y * 26.0));
float dots = mix(0.74 + 0.4 * smoothstep(0.5, 0.18, length(cell - 0.5)), 1.0, smoothstep(0.3, 0.9, fwidth(columns)));
if (vAdFace > 0.5) diffuseColor.rgb = led * dots * 1.08;`);
  };
  material.customProgramCacheKey = () => 'sportverse-ad-boards';
  return { material, uniforms };
}

/**
 * Exposure probe: every EXPOSURE_SAMPLE_MS, draw the scene small with the boards hidden and
 * everything else black (depth only matters), then draw just the boards with LED faces in their
 * surface id colour. Pixels left in each colour are the unoccluded LED area on screen.
 */
function createProbe() {
  const target = new WebGLRenderTarget(PROBE_SIZE.width, PROBE_SIZE.height);
  const occluder = new MeshBasicMaterial({ color: 0x000000, side: DoubleSide, fog: false });
  const ids = new ShaderMaterial({
    side: DoubleSide,
    vertexShader: `attribute float adFace; attribute float adSlot; varying float vId;
void main() { vId = adFace > 0.5 ? adSlot + 1.0 : 0.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `varying float vId;
void main() { gl_FragColor = vec4(vId * ${SURFACE_ID_STEP.toFixed(1)} / 255.0, 0.0, 0.0, 1.0); }`,
  });
  return { target, occluder, ids, pixels: new Uint8Array(PROBE_SIZE.width * PROBE_SIZE.height * 4) };
}

const rowOf = new Map(AD_CREATIVES.map((creative, row) => [creative.id, row]));

export default function AdBoards({ stadium, field, match, video, players, selfId, pose, serverNow, phase, phaseChangedAt, watching = false }: {
  stadium: StadiumDefinition; field: StadiumField; match: MatchDefinition; video: HTMLVideoElement | null;
  players: readonly Player[]; selfId: string | null; pose: RefObject<Pose>; serverNow: () => number;
  phase: MatchdayPhase; phaseChangedAt?: number;
  /** The focus view covers the 3D scene, so exposure is not sampled. */
  watching?: boolean;
}) {
  const { gl, scene, camera } = useThree();
  const mesh = useRef<Mesh>(null);
  const probe = useMemo(createProbe, []);
  useEffect(() => () => { probe.target.dispose(); probe.occluder.dispose(); probe.ids.dispose(); }, [probe]);
  // What each surface shows right now, for the exposure ledger.
  const shown = useRef(AD_SLOTS.map(() => ({ creative: '', takeover: false })));
  const nextSample = useRef(0);
  const reading = useRef<Promise<void> | null>(null);
  // One rotation per surface for this stadium and phase, as atlas rows.
  // The upper ribbon starts where it never shows the pitch-side boards' creative.
  const surfaces = useMemo(() => {
    const lists = AD_SLOTS.map(slot => adPlaylist(AD_CAMPAIGNS, slot, stadium.id, phase));
    return lists.map((list, index) => ({ playlist: list.map(id => rowOf.get(id)!),
      offset: index === 0 ? 0 : surfaceOffset(lists[0], list) }));
  }, [stadium.id, phase]);
  const takeoverRow = useMemo(() => {
    const creative = takeoverCreative(AD_CAMPAIGNS, stadium.id);
    return creative ? rowOf.get(creative) ?? null : null;
  }, [stadium.id]);
  const bands = useMemo(() => upperBandModules(getUpperTierFascia(stadium)), [stadium]);
  const billboard = useMemo(() => stadium.layout.cityDistrict ? plazaBillboard(stadium.layout.cityDistrict) : null, [stadium]);
  const carpets = useMemo(() => {
    const mainStand = stadium.layout.terraces?.find(terrace => terrace.id === 'left');
    const goal = stadium.layout.goals?.[0];
    return mainStand && goal ? cameraCarpets(field, goal.width, carpetViewpoint(field, mainStand)) : [];
  }, [stadium, field]);
  const geometry = useMemo(() => buildBoards(field, bands, billboard, carpets), [field, bands, billboard, carpets]);
  const atlas = useMemo(() => createAdAtlas(match), [match]);
  const board = useMemo(() => createBoardMaterial(atlas), [atlas]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(() => () => { atlas.texture.dispose(); board.material.dispose(); }, [atlas, board]);
  useFrame(() => {
    const { uniforms } = board;
    const playing = video && !video.paused && video.readyState >= 2;
    const nowMs = serverNow(), matchSeconds = playing ? video.currentTime : null;
    surfaces.forEach(({ playlist, offset }, index) => {
      const frame = adSchedule({ nowMs, offset, playlist, takeoverRow, goalRow: AD_CREATIVES.length,
        phase, phaseChangedAt, matchSeconds, match });
      uniforms.adCurrent.value.setComponent(index, frame.current);
      uniforms.adNext.value.setComponent(index, frame.next);
      uniforms.adProgress.value.setComponent(index, frame.progress);
      const row = frame.progress >= 0.5 ? frame.next : frame.current;
      shown.current[index] = { creative: frame.goal ? 'goal' : AD_CREATIVES[row]?.id ?? 'goal', takeover: frame.takeover };
    });
    sampleExposure(nowMs);
    // Your own avatar uses the predicted local pose; everyone else uses the latest server pose.
    let count = 0;
    const people = uniforms.adPeople.value;
    if (selfId && pose.current) people[count++].set(pose.current.x, pose.current.z);
    for (const player of players) {
      if (count >= MAX_PEOPLE) break;
      if (player.id !== selfId) people[count++].set(player.x, player.z);
    }
    uniforms.adPeopleCount.value = count;
  });

  function sampleExposure(nowMs: number) {
    const now = performance.now();
    if (reading.current || now < nextSample.current || !mesh.current || watching || document.hidden) return;
    nextSample.current = now + EXPOSURE_SAMPLE_MS;
    const board = mesh.current, previousTarget = gl.getRenderTarget(), autoClear = gl.autoClear;
    const override = scene.overrideMaterial, material = board.material;
    const clearColor = gl.getClearColor(new Color()), clearAlpha = gl.getClearAlpha();
    try {
      gl.setRenderTarget(probe.target);
      gl.autoClear = false;
      gl.setClearColor(0x000000, 1); gl.clear(true, true, true);
      board.visible = false; scene.overrideMaterial = probe.occluder;
      gl.render(scene, camera);
      board.visible = true; scene.overrideMaterial = override; board.material = probe.ids;
      gl.render(board, camera);
    } finally {
      board.material = material; board.visible = true; scene.overrideMaterial = override;
      gl.setRenderTarget(previousTarget); gl.autoClear = autoClear; gl.setClearColor(clearColor, clearAlpha);
    }
    const drawMs = performance.now() - now;
    // Read back without stalling the GPU; the sample keeps what each surface showed when drawn.
    const shownAtSample = shown.current.map(entry => ({ ...entry })), context = { stadiumId: stadium.id, phase };
    reading.current = gl.readRenderTargetPixelsAsync(probe.target, 0, 0, PROBE_SIZE.width, PROBE_SIZE.height, probe.pixels)
      .then(() => {
        const counts = countSurfacePixels(probe.pixels, AD_SLOTS.length);
        const readings: ExposureReading[] = AD_SLOTS.map((slot, index) => ({ slot, pixels: counts[index], ...shownAtSample[index] }));
        adExposureLedger.sample(nowMs, readings, context);
        // drawMs: main-thread cost of the probe draw, for performance checks.
        gl.domElement.dataset.adExposure = JSON.stringify({ drawMs: Math.round(drawMs * 100) / 100,
          pixels: Object.fromEntries(AD_SLOTS.map((slot, index) => [slot, counts[index]])),
          rows: adExposureLedger.rows().map(row => [row.slot, row.creative, row.viewableMs, row.impressions]) });
      })
      .catch(() => { /* A lost context or disposed target skips this sample. */ })
      .finally(() => { reading.current = null; });
  }
  return <mesh ref={mesh} name="pitch-ad-boards" geometry={geometry} material={board.material} raycast={() => undefined}
    userData={{ creatives: AD_CREATIVES.map(creative => creative.id), passThrough: true, upperBandPanels: bands.length, plazaBillboard: billboard?.buildingId ?? null, cameraCarpets: carpets.length }}/>;
}
