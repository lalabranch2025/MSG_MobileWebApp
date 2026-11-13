import { useLoader } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import { CanvasTexture, Mesh, SRGBColorSpace } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { BOARD, CHEER_STANDS, KIOSK, TUNNEL } from '../../../shared/movement';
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
    g.fillStyle = '#18332e';
    g.fillRect(0, 92, width, 317);
    for (let y = 106; y < 400; y += 12) {
      for (let x = 12; x < width; x += 12) {
        g.fillStyle = '#254139';
        g.fillRect(x, y, 2, 2);
      }
    }
    lettering('S P O R T V E R S E', 512, 48, 49);
    g.fillStyle = '#6bc29a';
    g.fillRect(34, 127, 13, 67);
    g.fillStyle = '#f18d5d';
    g.fillRect(width - 47, 127, 13, 67);
    lettering('FOREST FC', 255, 155, 60, '#a5e7ba');
    lettering('CORAL SC', 769, 155, 60, '#ffb48e');
    lettering('2', 257, 304, 223);
    lettering('–', 512, 299, 80, '#7c9d8f');
    lettering('1', 766, 304, 223);
    g.fillStyle = '#e58c53';
    g.fillRect(0, 412, width, 5);
    lettering('2ND HALF     /     67:24', 512, 461, 45);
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

export default function Lounge() {
  const { scene } = useLoader(GLTFLoader, '/models/north-end.glb');
  const geometry = useMemo(buildScenery, []);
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
  return <>
    <mesh geometry={geometry} castShadow receiveShadow>
      <meshStandardMaterial vertexColors roughness={0.97} flatShading />
    </mesh>
    <primitive object={concourse} position-x={TUNNEL.x} dispose={null} />
    <mesh position={[TUNNEL.x, 4.44, TUNNEL.frontZ + 0.143]}>
      <planeGeometry args={[5.45, 0.4]} />
      <meshBasicMaterial map={signs.gate} toneMapped={false} />
    </mesh>
    {CHEER_STANDS.map((stand, index) => <mesh key={stand.x}
      position={[stand.x, 1.13, stand.z + stand.depth / 2 - 0.015]}>
      <planeGeometry args={[stand.width - 0.14, 0.39]} />
      <meshBasicMaterial map={signs.terraces[index]} toneMapped={false} />
    </mesh>)}
    <mesh position={[BOARD.x, 3.47, BOARD.z + 0.267]}>
      <planeGeometry args={[5.92, 2.94]} />
      <meshBasicMaterial map={signs.board} toneMapped={false} />
    </mesh>
    <mesh position={[KIOSK.x, 2.44, KIOSK.z + 0.202]}>
      <planeGeometry args={[2.47, 0.55]} />
      <meshBasicMaterial map={signs.kiosk} toneMapped={false} />
    </mesh>
    <mesh rotation={[-Math.PI / 2, 0, 0]} position-y={-0.949} receiveShadow>
      <planeGeometry args={[180, 180]} />
      <shadowMaterial transparent opacity={0.17} />
    </mesh>
  </>;
}
