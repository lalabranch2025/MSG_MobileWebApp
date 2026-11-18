import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import {
  BoxGeometry, CanvasTexture, Color, DoubleSide, InstancedMesh, Matrix4, PlaneGeometry,
  Quaternion, SRGBColorSpace, Vector3, VideoTexture,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { LoungeProps } from '../Lounge';
import { buildStadium, type BackgroundSeat, type StadiumTheme } from './geometry';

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

function BowlSeats({ seats }: { seats: BackgroundSeat[] }) {
  const mesh = useRef<InstancedMesh>(null!);
  const crowd = useRef<InstancedMesh>(null!);
  const geometry = useMemo(() => {
    const seat = new PlaneGeometry(0.69, 0.45).rotateX(-Math.PI / 2);
    const back = new PlaneGeometry(0.69, 0.47).translate(0, 0.24, -0.19);
    const merged = mergeGeometries([seat, back])!;
    seat.dispose(); back.dispose();
    return merged;
  }, []);
  const crowdGeometry = useMemo(() => {
    const body = new BoxGeometry(0.36, 0.43, 0.23).translate(0, 0.25, 0);
    const head = new BoxGeometry(0.23, 0.23, 0.23).translate(0, 0.58, 0);
    const merged = mergeGeometries([body, head])!;
    body.dispose(); head.dispose();
    return merged;
  }, []);
  const occupied = useMemo(() => seats.filter((_, index) => index % 3 === 0), [seats]);
  useLayoutEffect(() => {
    const matrix = new Matrix4(), rotation = new Quaternion(), axis = new Vector3(0, 1, 0);
    const position = new Vector3(), scale = new Vector3(1, 1, 1), color = new Color();
    for (const [index, seat] of seats.entries()) {
      matrix.compose(position.set(seat.x, seat.y, seat.z), rotation.setFromAxisAngle(axis, seat.yaw), scale);
      mesh.current.setMatrixAt(index, matrix);
      mesh.current.setColorAt(index, color.set(seat.color));
    }
    for (const [index, seat] of occupied.entries()) {
      matrix.compose(position.set(seat.x, seat.y + 0.1, seat.z), rotation.setFromAxisAngle(axis, seat.yaw), scale);
      crowd.current.setMatrixAt(index, matrix);
      crowd.current.setColorAt(index, color.set(index % 4 === 0 ? '#bdb5a1' : index % 4 === 1 ? '#34404b' : seat.color));
    }
    for (const instance of [mesh.current, crowd.current]) {
      instance.instanceMatrix.needsUpdate = true;
      if (instance.instanceColor) instance.instanceColor.needsUpdate = true;
      instance.computeBoundingSphere();
    }
  }, [seats, occupied]);
  useEffect(() => () => { geometry.dispose(); crowdGeometry.dispose(); }, [geometry, crowdGeometry]);
  // Keep club-coloured seats in the overview; distant spectators add no detail there.
  useFrame(({ camera }) => {
    crowd.current.visible = camera.position.y < 70;
  });
  return <>
    <instancedMesh ref={mesh} args={[geometry, undefined, seats.length]}>
      <meshStandardMaterial roughness={0.95} side={DoubleSide}/>
    </instancedMesh>
    <instancedMesh ref={crowd} args={[crowdGeometry, undefined, occupied.length]}>
      <meshStandardMaterial roughness={1} flatShading/>
    </instancedMesh>
  </>;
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
  function pickChair(event: ThreeEvent<MouseEvent>) {
    if (!onSit || event.delta >= 3 || event.button !== 0 || event.intersections[0]?.object !== event.object) return;
    const { x, y, z } = event.point;
    const seat = layout.seats.find(candidate => {
      const dx = x - candidate.x, dz = z - candidate.z;
      const cosine = Math.cos(candidate.yaw), sine = Math.sin(candidate.yaw);
      const across = cosine * dx - sine * dz, along = sine * dx + cosine * dz;
      return Math.abs(across) <= 0.24 && along >= -0.25 && along <= 0.23 &&
        y > candidate.y - 0.12 && y < candidate.y + 0.48;
    });
    if (seat) { event.stopPropagation(); onSit(seat.id); }
  }
  const { board, tunnel, kiosk } = layout;
  // Rotating the planes, rather than showing their backs, keeps the score readable on every side.
  const screenFaces = board.depth ? [
    { side: 'near', x: board.x, z: board.z + board.depth / 2 + 0.26, yaw: 0, width: board.width },
    { side: 'right', x: board.x + board.width / 2 + 0.26, z: board.z, yaw: Math.PI / 2, width: board.depth },
    { side: 'far', x: board.x, z: board.z - board.depth / 2 - 0.26, yaw: Math.PI, width: board.width },
    { side: 'left', x: board.x - board.width / 2 - 0.26, z: board.z, yaw: -Math.PI / 2, width: board.depth },
  ] : [{ side: 'near', x: board.x, z: board.z + 0.26, yaw: 0, width: board.width }];
  return <group name={stadium.id} userData={{ stadiumId: stadium.id, pitchLength: stadium.pitch.length }}>
    <mesh geometry={structure.geometry} onClick={onSit ? pickChair : undefined}>
      <meshStandardMaterial vertexColors roughness={0.94} flatShading side={DoubleSide}/>
    </mesh>
    <BowlSeats seats={structure.seats}/>
    <mesh position={[structure.cx, structure.farRoofY - 2, structure.far - 3.68]}>
      <planeGeometry args={[34, 1.45]}/><meshBasicMaterial map={textures.stand} toneMapped={false}/>
    </mesh>
    <mesh position={[structure.cx, 4, structure.far - 5]}>
      <planeGeometry args={[43, 4.3]}/><meshBasicMaterial map={textures.club} toneMapped={false}/>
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
