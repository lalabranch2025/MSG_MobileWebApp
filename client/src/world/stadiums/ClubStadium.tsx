import { useThree, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import {
  BoxGeometry, BufferAttribute, CanvasTexture, Color, DoubleSide, InstancedMesh, Matrix4,
  Quaternion, SRGBColorSpace, Vector3, VideoTexture,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { LoungeProps } from '../Lounge';
import { useModelGeometry } from '../modelGeometry';
import { buildStadium, type StadiumTheme } from './geometry';
import type { Seat } from '../../../../shared/seats';
import ClubPlaza from './ClubPlaza';
import HangingScoreboard from './HangingScoreboard';
import StadiumEntrance from './StadiumEntrance';
import Dugouts from './Dugouts';
import { hasSeatMosaic, seatMosaicIndices } from './seatMosaic';
import { CHAIR, type Terrace } from '../../../../shared/terraces';
import type { StadiumDefinition } from '../../../../shared/stadiums';
import { getCornerSeats } from './cornerStands';
import { getCornerScreens } from './decorativeStands';
import { tunnelGateSign } from './tunnelSign';

function lettering(text: string, background: string, foreground: string, secondary?: string) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024; canvas.height = secondary ? 512 : 128;
  const context = canvas.getContext('2d')!;
  context.fillStyle = background;
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = foreground;
  context.textAlign = 'center'; context.textBaseline = 'middle';
  context.font = '700 ' + (secondary ? 62 : 76) + 'px Arial, sans-serif';
  context.fillText(text, 512, secondary ? 185 : 68, 970);
  if (secondary) {
    context.font = '500 34px Arial, sans-serif';
    context.fillText(secondary, 512, 315, 960);
    context.font = '700 25px Arial, sans-serif';
    context.fillText('SPORTVERSE · DEMO MATCH', 512, 435);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

// An original clock face for the Clock End, set to a traditional 3 p.m. kick-off.
function clockFace() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const c = canvas.getContext('2d')!;
  c.translate(256, 256);
  c.fillStyle = '#f7f4ea'; c.beginPath(); c.arc(0, 0, 250, 0, Math.PI * 2); c.fill();
  c.strokeStyle = '#1d232b'; c.lineWidth = 16; c.beginPath(); c.arc(0, 0, 236, 0, Math.PI * 2); c.stroke();
  for (let tick = 0; tick < 60; tick++) {
    const hour = tick % 5 === 0, angle = tick / 60 * Math.PI * 2;
    c.lineWidth = hour ? 14 : 5;
    c.beginPath();
    c.moveTo(Math.sin(angle) * (hour ? 176 : 200), -Math.cos(angle) * (hour ? 176 : 200));
    c.lineTo(Math.sin(angle) * 218, -Math.cos(angle) * 218); c.stroke();
  }
  c.lineCap = 'round';
  c.lineWidth = 20; c.beginPath(); c.moveTo(0, 0); c.lineTo(120, 0); c.stroke();
  c.lineWidth = 12; c.beginPath(); c.moveTo(0, 26); c.lineTo(0, -186); c.stroke();
  c.fillStyle = '#db0007'; c.beginPath(); c.arc(0, 0, 18, 0, Math.PI * 2); c.fill();
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** Blender-built chair (assets/blender/props/seat.py); origin at the seat point, facing +Z. */
const SEAT_MODEL = '/models/props/seat.glb';

// Built-in chair, shown until the model loads and kept if it fails. White vertex colours
// keep the instance colour unchanged, matching the model's material setup.
function chairFallback() {
  const cushion = new BoxGeometry(0.62, 0.09, 0.46).translate(0, -0.025, 0);
  const back = new BoxGeometry(0.62, 0.46, 0.075).translate(0, 0.23, -0.20);
  const support = new BoxGeometry(0.08, 0.42, 0.08).translate(0, -0.26, 0);
  const merged = mergeGeometries([cushion, back, support])!;
  cushion.dispose(); back.dispose(); support.dispose();
  merged.setAttribute('color', new BufferAttribute(new Float32Array(merged.getAttribute('position').count * 3).fill(1), 3));
  return merged;
}

function BowlSeats({ stadiumId, seats, terraces, theme, onSit }: {
  stadiumId: string; seats: readonly Seat[]; terraces: readonly Terrace[]; theme: StadiumTheme; onSit?: (id: string) => void;
}) {
  const mesh = useRef<InstancedMesh>(null!);
  const fallback = useMemo(chairFallback, []);
  const { geometry, source } = useModelGeometry(SEAT_MODEL, 'prop_seat', fallback);
  const canvas = useThree(state => state.gl.domElement);
  useEffect(() => { canvas.dataset.seatModel = source; }, [canvas, source]);
  useLayoutEffect(() => {
    const matrix = new Matrix4(), rotation = new Quaternion(), axis = new Vector3(0, 1, 0);
    const position = new Vector3(), scale = new Vector3(1, 1, 1), color = new Color();
    // White chairs spell the stand's lettering; stands without lettering keep a stripe every nine rows.
    const mosaic = seatMosaicIndices(stadiumId, seats, terraces);
    const striped = theme.variant !== 'old-trafford';
    for (const [index, seat] of seats.entries()) {
      matrix.compose(position.set(seat.x, seat.y, seat.z), rotation.setFromAxisAngle(axis, seat.yaw), scale);
      mesh.current.setMatrixAt(index, matrix);
      const secondary = mosaic.has(index)
        || (striped && !hasSeatMosaic(stadiumId, seat.terraceId) && (seat.row ?? 0) % 9 === 0);
      mesh.current.setColorAt(index, color.set(secondary ? theme.secondary : theme.primary));
    }
    mesh.current.instanceMatrix.needsUpdate = true;
    if (mesh.current.instanceColor) mesh.current.instanceColor.needsUpdate = true;
    mesh.current.computeBoundingSphere();
    // A new geometry recreates the InstancedMesh, so its matrices and colours are set again.
  }, [seats, theme, geometry]);
  // The loaded model is cached and shared between stadiums; only the fallback is owned here.
  useEffect(() => () => fallback.dispose(), [fallback]);
  function pickChair(event: ThreeEvent<MouseEvent>) {
    if (!onSit || event.delta >= 3 || event.button !== 0 || event.instanceId === undefined
      || event.intersections[0]?.object !== event.object) return;
    const seat = seats[event.instanceId];
    if (seat) { event.stopPropagation(); onSit(seat.id); }
  }
  // The instance index is the shared seat index, so a clicked chair has the same identity on every client.
  return <instancedMesh name="stadium-seats" ref={mesh} args={[geometry, undefined, seats.length]} onClick={onSit ? pickChair : undefined}>
    <meshStandardMaterial roughness={0.88} vertexColors/>
  </instancedMesh>;
}

/**
 * Chairs in the lower corner bowls. They match the stands either side (club colour, a
 * stripe every nine rows) but are scenery: no seat IDs, never selectable or occupied.
 */
function CornerChairs({ stadium, theme, blockClicks }: { stadium: StadiumDefinition; theme: StadiumTheme; blockClicks: boolean }) {
  const mesh = useRef<InstancedMesh>(null!);
  const seats = useMemo(() => getCornerSeats(stadium), [stadium]);
  const fallback = useMemo(chairFallback, []);
  const { geometry } = useModelGeometry(SEAT_MODEL, 'prop_seat', fallback);
  useLayoutEffect(() => {
    if (!mesh.current) return;
    const matrix = new Matrix4(), rotation = new Quaternion(), axis = new Vector3(0, 1, 0);
    const position = new Vector3(), scale = new Vector3(1, 1, 1), color = new Color();
    const striped = theme.variant !== 'old-trafford';
    for (const [index, seat] of seats.entries()) {
      matrix.compose(position.set(seat.x, seat.y + CHAIR.seatHeight, seat.z), rotation.setFromAxisAngle(axis, seat.yaw), scale);
      mesh.current.setMatrixAt(index, matrix);
      mesh.current.setColorAt(index, color.set(striped && seat.row % 9 === 0 ? theme.secondary : theme.primary));
    }
    mesh.current.instanceMatrix.needsUpdate = true;
    if (mesh.current.instanceColor) mesh.current.instanceColor.needsUpdate = true;
    mesh.current.computeBoundingSphere();
  }, [seats, theme, geometry]);
  useEffect(() => () => fallback.dispose(), [fallback]);
  if (!seats.length) return null;
  // Like the stadium shell, a click on these chairs never reaches a selectable chair behind them.
  return <instancedMesh name="corner-chairs" ref={mesh} args={[geometry, undefined, seats.length]}
    onClick={blockClicks ? event => event.stopPropagation() : undefined}>
    <meshStandardMaterial roughness={0.88} vertexColors/>
  </instancedMesh>;
}

export default function ClubStadium({ stadium, match, video, inRoom, onSit, previewSeat, theme }: LoungeProps & { theme: StadiumTheme }) {
  const { layout } = stadium;
  const structure = useMemo(() => buildStadium(stadium, theme), [stadium, theme]);
  const textures = useMemo(() => ({
    club: lettering(theme.club, theme.primary, '#ffffff'),
    stand: lettering(theme.stand, theme.primary, '#ffffff'),
    gate: lettering(theme.entrance, theme.primary, '#fff4db'),
    kiosk: lettering('MATCHDAY BAR', theme.primary, '#ffffff'),
    poster: lettering(stadium.name.toUpperCase(), '#172a3d', '#e3edf4', match.home + ' / ' + match.away),
    clock: theme.variant === 'emirates' ? clockFace() : undefined,
  }), [stadium, match, theme]);
  const broadcast = useMemo(() => {
    if (!video || !inRoom) return null;
    const texture = new VideoTexture(video);
    texture.colorSpace = SRGBColorSpace;
    return texture;
  }, [video, inRoom]);
  useEffect(() => () => broadcast?.dispose(), [broadcast]);
  const cornerScreens = useMemo(() => getCornerScreens(stadium), [stadium]);
  useEffect(() => () => structure.geometry.dispose(), [structure]);
  useEffect(() => () => Object.values(textures).forEach(texture => texture?.dispose()), [textures]);
  const { tunnel, kiosk } = layout;
  const gateSign = tunnelGateSign(layout).sign;
  return <group name={stadium.id} userData={{ stadiumId: stadium.id, pitchLength: stadium.pitch.length }}>
    <mesh geometry={structure.geometry} onClick={onSit ? event => event.stopPropagation() : undefined}>
      <meshStandardMaterial vertexColors roughness={0.94} flatShading side={DoubleSide}/>
    </mesh>
    <BowlSeats stadiumId={stadium.id} seats={layout.seats} terraces={layout.terraces ?? []} theme={theme} onSit={onSit}/>
    <CornerChairs stadium={stadium} theme={theme} blockClicks={!!onSit}/>
    {/* The corner screens show the same match as the centre screen, or its poster before joining. */}
    {cornerScreens.map((screen, index) => <group key={index} name="corner-screen"
      position={[screen.x, screen.y, screen.z]} rotation-y={screen.yaw}>
      <mesh position-z={-0.3}><boxGeometry args={[screen.width + 0.9, screen.height + 0.9, 0.5]}/>
        <meshStandardMaterial color="#151b24" roughness={0.8}/></mesh>
      <mesh><planeGeometry args={[screen.width, screen.height]}/>
        <meshBasicMaterial map={broadcast ?? textures.poster} toneMapped={false}/></mesh>
    </group>)}
    <ClubPlaza stadium={stadium} theme={theme}/>
    {layout.dugouts && <Dugouts dugouts={layout.dugouts} homeColor={theme.primary}/>}
    {layout.entranceBuildings && theme.facade && <StadiumEntrance layout={layout} facade={theme.facade}/>}
    <HangingScoreboard stadium={stadium} match={match} theme={theme} video={video}
      broadcast={broadcast} poster={textures.poster}/>
    <mesh position={[structure.cx, structure.farRoofY - 2, structure.far - 3.68]}>
      <planeGeometry args={[34, 1.45]}/><meshBasicMaterial map={textures.stand} toneMapped={false}/>
    </mesh>
    {theme.variant === 'old-trafford' && [-1, 1].map(side => <mesh key={side}
      position={[structure.cx + side * 28, 20.8, 1.68]} rotation-y={Math.PI}>
      <planeGeometry args={[26, 1.45]}/><meshBasicMaterial map={textures.club} toneMapped={false}/>
    </mesh>)}
    {theme.variant === 'emirates' && <>
      <mesh name="emirates-club-fascia" position={[structure.cx - 27, 24.3, -10.02]} rotation-y={Math.PI}>
        <planeGeometry args={[24, 1.8]}/><meshBasicMaterial map={textures.club} toneMapped={false}/>
      </mesh>
      <mesh name="clock-end-clock" position={[structure.cx + 27, 24.3, -10.05]} rotation-y={Math.PI}>
        <circleGeometry args={[2.05, 48]}/><meshBasicMaterial map={textures.clock} toneMapped={false}/>
      </mesh>
    </>}
    {/* Faces into the tunnel (+z) on the header board, so it reads unmirrored on the way out. */}
    <mesh name="tunnel-gate-sign" position={[gateSign.x, gateSign.y, gateSign.z]}>
      <planeGeometry args={[gateSign.width, gateSign.height]}/><meshBasicMaterial map={textures.gate} toneMapped={false}/>
    </mesh>
    {layout.cityDistrict?.enclosedApproach && <mesh name="tunnel-square-sign" position={[tunnel.x, 4.44, tunnel.backZ + 0.21]}>
      <planeGeometry args={[tunnel.width, 0.53]}/><meshBasicMaterial map={textures.club} toneMapped={false}/>
    </mesh>}
    {layout.cheerStands.map((stand, index) => <mesh key={index} position={[stand.x, 0.24, stand.z + stand.depth / 2 + 0.03]}>
      <planeGeometry args={[stand.width - 0.1, 0.3]}/><meshBasicMaterial map={index ? textures.stand : textures.club} toneMapped={false}/>
    </mesh>)}
    <mesh position={[kiosk.x, 2.47, kiosk.z + 0.19]}>
      <planeGeometry args={[2.7, 0.45]}/><meshBasicMaterial map={textures.kiosk} toneMapped={false}/>
    </mesh>
    {previewSeat && <mesh raycast={() => {}} position={[previewSeat.x, previewSeat.y + 0.018, previewSeat.z]} rotation-x={-Math.PI / 2} rotation-z={-previewSeat.yaw}>
      <ringGeometry args={[0.33, 0.39, 4, 1, Math.PI / 4]}/><meshBasicMaterial color="#b3f6fa" toneMapped={false}/>
    </mesh>}
  </group>;
}
