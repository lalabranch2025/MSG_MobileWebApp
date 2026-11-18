import type { ThreeEvent } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import {
  BoxGeometry, CanvasTexture, Color, DoubleSide, InstancedMesh, Matrix4,
  Quaternion, SRGBColorSpace, Vector3, VideoTexture,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { LoungeProps } from '../Lounge';
import { buildStadium, type StadiumTheme } from './geometry';
import type { Seat } from '../../../../shared/seats';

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

function BowlSeats({ seats, theme, onSit }: { seats: readonly Seat[]; theme: StadiumTheme; onSit?: (id: string) => void }) {
  const mesh = useRef<InstancedMesh>(null!);
  const geometry = useMemo(() => {
    const cushion = new BoxGeometry(0.62, 0.09, 0.46).translate(0, -0.025, 0);
    const back = new BoxGeometry(0.62, 0.46, 0.075).translate(0, 0.23, -0.20);
    const support = new BoxGeometry(0.08, 0.42, 0.08).translate(0, -0.26, 0);
    const merged = mergeGeometries([cushion, back, support])!;
    cushion.dispose(); back.dispose(); support.dispose();
    return merged;
  }, []);
  useLayoutEffect(() => {
    const matrix = new Matrix4(), rotation = new Quaternion(), axis = new Vector3(0, 1, 0);
    const position = new Vector3(), scale = new Vector3(1, 1, 1), color = new Color();
    for (const [index, seat] of seats.entries()) {
      matrix.compose(position.set(seat.x, seat.y, seat.z), rotation.setFromAxisAngle(axis, seat.yaw), scale);
      mesh.current.setMatrixAt(index, matrix);
      mesh.current.setColorAt(index, color.set((seat.row ?? 0) % 9 === 0 ? theme.secondary : theme.primary));
    }
    mesh.current.instanceMatrix.needsUpdate = true;
    if (mesh.current.instanceColor) mesh.current.instanceColor.needsUpdate = true;
    mesh.current.computeBoundingSphere();
  }, [seats, theme]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  function pickChair(event: ThreeEvent<MouseEvent>) {
    if (!onSit || event.delta >= 3 || event.button !== 0 || event.instanceId === undefined
      || event.intersections[0]?.object !== event.object) return;
    const seat = seats[event.instanceId];
    if (seat) { event.stopPropagation(); onSit(seat.id); }
  }
  // The instance index is the shared seat index, so a clicked chair has the same identity on every client.
  return <instancedMesh name="stadium-seats" ref={mesh} args={[geometry, undefined, seats.length]} onClick={onSit ? pickChair : undefined}>
    <meshStandardMaterial roughness={0.88}/>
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
  }), [stadium, match, theme]);
  const broadcast = useMemo(() => {
    if (!video || !inRoom) return null;
    const texture = new VideoTexture(video);
    texture.colorSpace = SRGBColorSpace;
    return texture;
  }, [video, inRoom]);
  useEffect(() => () => broadcast?.dispose(), [broadcast]);
  useEffect(() => () => structure.geometry.dispose(), [structure]);
  useEffect(() => () => Object.values(textures).forEach(texture => texture.dispose()), [textures]);
  const { board, tunnel, kiosk } = layout;
  // Rotating the planes, rather than showing their backs, keeps the score readable on every side.
  const screenFaces = board.depth ? [
    { side: 'near', x: board.x, z: board.z + board.depth / 2 + 0.26, yaw: 0, width: board.width },
    { side: 'right', x: board.x + board.width / 2 + 0.26, z: board.z, yaw: Math.PI / 2, width: board.depth },
    { side: 'far', x: board.x, z: board.z - board.depth / 2 - 0.26, yaw: Math.PI, width: board.width },
    { side: 'left', x: board.x - board.width / 2 - 0.26, z: board.z, yaw: -Math.PI / 2, width: board.depth },
  ] : [{ side: 'near', x: board.x, z: board.z + 0.26, yaw: 0, width: board.width }];
  return <group name={stadium.id} userData={{ stadiumId: stadium.id, pitchLength: stadium.pitch.length }}>
    <mesh geometry={structure.geometry} onClick={onSit ? event => event.stopPropagation() : undefined}>
      <meshStandardMaterial vertexColors roughness={0.94} flatShading side={DoubleSide}/>
    </mesh>
    <BowlSeats seats={layout.seats} theme={theme} onSit={onSit}/>
    <mesh position={[structure.cx, structure.farRoofY - 2, structure.far - 3.68]}>
      <planeGeometry args={[34, 1.45]}/><meshBasicMaterial map={textures.stand} toneMapped={false}/>
    </mesh>
    <mesh position={[tunnel.x, 4.44, tunnel.frontZ + 0.22]}>
      <planeGeometry args={[tunnel.width, 0.53]}/><meshBasicMaterial map={textures.gate} toneMapped={false}/>
    </mesh>
    {layout.cheerStands.map((stand, index) => <mesh key={index} position={[stand.x, 0.24, stand.z + stand.depth / 2 + 0.03]}>
      <planeGeometry args={[stand.width - 0.1, 0.3]}/><meshBasicMaterial map={index ? textures.stand : textures.club} toneMapped={false}/>
    </mesh>)}
    {screenFaces.map(face => <mesh key={face.side} name={'match-screen-' + face.side}
      position={[face.x, board.centerY, face.z]} rotation-y={face.yaw}>
      <planeGeometry args={[face.width, board.height]}/>
      <meshBasicMaterial key={broadcast ? 'video' : 'poster'} map={broadcast ?? textures.poster} toneMapped={false}/>
    </mesh>)}
    <mesh position={[kiosk.x, 2.47, kiosk.z + 0.19]}>
      <planeGeometry args={[2.7, 0.45]}/><meshBasicMaterial map={textures.kiosk} toneMapped={false}/>
    </mesh>
    {previewSeat && <mesh raycast={() => {}} position={[previewSeat.x, previewSeat.y + 0.018, previewSeat.z]} rotation-x={-Math.PI / 2} rotation-z={-previewSeat.yaw}>
      <ringGeometry args={[0.33, 0.39, 4, 1, Math.PI / 4]}/><meshBasicMaterial color="#b3f6fa" toneMapped={false}/>
    </mesh>}
  </group>;
}
