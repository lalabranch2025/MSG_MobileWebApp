import { useLoader, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import { CanvasTexture, Mesh, SRGBColorSpace, VideoTexture } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { BOARD, CHEER_STANDS, KIOSK, TUNNEL } from '../../../shared/northEnd';
import { SEATS, type Seat } from '../../../shared/seats';
import { buildScenery } from './scenery';

type Sign = 'board' | 'kiosk' | 'gate' | 'left-stand' | 'right-stand';

function signTexture(kind: Sign) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = kind === 'board' ? 504 : kind === 'gate' ? 80 : 216;
  const g = canvas.getContext('2d')!;
  const { width, height } = canvas;
  g.fillStyle = kind === 'right-stand' ? '#a43f29' : '#143e37';
  g.fillRect(0, 0, width, height);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const lettering = (text: string, x: number, y: number, size: number, color = '#fff4d9') => {
    g.fillStyle = color;
    g.font = 'bold ' + size + 'px Arial, sans-serif';
    g.fillText(text, x, y);
  };

  if (kind === 'board') {
    const sky = g.createLinearGradient(0, 0, width, height);
    sky.addColorStop(0, '#22486e'); sky.addColorStop(1, '#101a30');
    g.fillStyle = sky; g.fillRect(0, 0, width, height);
    lettering('S P O R T V E R S E', 512, 82, 35, '#b5d6ff');
    lettering('NORTH END', 512, 225, 122);
    lettering('F O R E S T    F C     /     C O R A L    S C', 512, 354, 34, '#cde3fa');
  } else if (kind === 'gate') {
    lettering('N O R T H    E N D     /     응 원 석', 512, 42, 54);
    for (const x of [48, 96, 868, 916]) {
      g.fillStyle = '#e78b5e';
      g.beginPath();
      g.moveTo(x, 62);
      g.lineTo(x + 25, 18);
      g.lineTo(x + 41, 18);
      g.lineTo(x + 16, 62);
      g.fill();
    }
  } else {
    const text = kind === 'kiosk' ? 'SNACK BAR' : kind === 'left-stand' ? 'FOREST  FC' : 'CORAL  SC';
    lettering(text, 512, 112, 124);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

export default function Lounge({ video, inRoom, onSit, previewSeat }: {
  video: HTMLVideoElement | null; inRoom: boolean; onSit?: (id: string) => void; previewSeat?: Seat;
}) {
  const { scene } = useLoader(GLTFLoader, '/models/north-end.glb');
  const geometry = useMemo(buildScenery, []);
  const broadcast = useMemo(() => {
    if (!video || !inRoom) return null;
    const texture = new VideoTexture(video);
    texture.colorSpace = SRGBColorSpace;
    return texture;
  }, [video, inRoom]);
  useEffect(() => () => broadcast?.dispose(), [broadcast]);
  // Clone only the scene graph; the loader cache owns the shared GLB GPU resources.
  const concourse = useMemo(() => {
    const instance = scene.clone(true);
    instance.traverse(part => {
      if (part instanceof Mesh) {
        part.castShadow = part.name !== 'TunnelLights' && part.name !== 'ConcourseApron';
        part.receiveShadow = true;
      }
    });
    return instance;
  }, [scene]);
  const signs = useMemo(() => ({
    board: signTexture('board'), kiosk: signTexture('kiosk'), gate: signTexture('gate'),
    terraces: [signTexture('left-stand'), signTexture('right-stand')],
  }), []);
  useEffect(() => () => {
    geometry.dispose();
    for (const texture of [signs.board, signs.kiosk, signs.gate, ...signs.terraces]) texture.dispose();
  }, [geometry, signs]);
  function pickChair(event: ThreeEvent<MouseEvent>) {
    if (!onSit || event.delta >= 3 || event.button !== 0) return;
    // Match the hit surface to the cushion or backrest of a chair.
    if (event.intersections[0]?.object !== event.object) return;
    const point = event.point;
    let best = Infinity;
    let id: string | undefined;
    for (const seat of SEATS) {
      const dx = point.x - seat.x, dz = point.z - seat.z;
      if (Math.abs(dx) > (seat.id.startsWith('bench-') ? 0.46 : 0.32) ||
          Math.abs(dz) > 0.34 || point.y < seat.y - 0.14 || point.y > seat.y + 0.50) continue;
      const distance = dx * dx + dz * dz;
      if (distance < best) { best = distance; id = seat.id; }
    }
    if (id) { event.stopPropagation(); onSit(id); }
  }
  return <>
    <mesh geometry={geometry} castShadow receiveShadow onClick={onSit ? pickChair : undefined}>
      <meshStandardMaterial vertexColors roughness={0.97} flatShading />
    </mesh>
    <primitive object={concourse} position-x={TUNNEL.x} dispose={null} onClick={onSit ? pickChair : undefined} />
    {previewSeat && <mesh position={[previewSeat.x, previewSeat.y + 0.035, previewSeat.z]} rotation-x={-Math.PI / 2}>
      <ringGeometry args={[0.33, 0.39, 4, 1, Math.PI / 4]} />
      <meshBasicMaterial color="#adf6ff" toneMapped={false} />
    </mesh>}
    <mesh position={[TUNNEL.x, 4.44, TUNNEL.frontZ + 0.143]}>
      <planeGeometry args={[5.45, 0.4]} />
      <meshBasicMaterial map={signs.gate} toneMapped={false} />
    </mesh>
    {CHEER_STANDS.map((stand, index) => <mesh key={stand.x}
      position={[stand.x, 1.13, stand.z + stand.depth / 2 - 0.015]}>
      <planeGeometry args={[stand.width - 0.14, 0.39]} />
      <meshBasicMaterial map={signs.terraces[index]} toneMapped={false} />
    </mesh>)}
    <mesh position={[BOARD.x, BOARD.centerY, BOARD.z + 0.265]}>
      <planeGeometry args={[BOARD.width + 0.10, BOARD.height + 0.10]} />
      <meshBasicMaterial color="#4294ff" toneMapped={false} />
    </mesh>
    <mesh position={[BOARD.x, BOARD.centerY, BOARD.z + 0.27]}>
      <planeGeometry args={[BOARD.width, BOARD.height]} />
      <meshBasicMaterial key={broadcast ? 'live' : 'poster'} map={broadcast ?? signs.board} toneMapped={false} />
    </mesh>
    <mesh position={[KIOSK.x, 2.44, KIOSK.z + 0.202]}>
      <planeGeometry args={[2.47, 0.55]} />
      <meshBasicMaterial map={signs.kiosk} toneMapped={false} />
    </mesh>
  </>;
}
