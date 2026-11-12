import { useEffect, useMemo } from 'react';
import { CanvasTexture, SRGBColorSpace } from 'three';
import { BOARD, KIOSK } from '../../../shared/movement';
import { buildScenery } from './scenery';

function signTexture(kiosk: boolean) {
  const canvas = document.createElement('canvas');
  canvas.width = kiosk ? 512 : 1024;
  canvas.height = kiosk ? 112 : 500;
  const g = canvas.getContext('2d')!;
  const w = canvas.width;
  g.fillStyle = '#203e39';
  g.fillRect(0, 0, w, canvas.height);
  g.textAlign = 'center';
  if (kiosk) {
    g.fillStyle = '#fff0cc';
    g.font = 'bold 69px Arial, sans-serif';
    g.fillText('SNACK BAR', 256, 80);
  } else {
    g.fillStyle = '#f2e4ba';
    g.font = 'bold 47px Arial, sans-serif';
    g.fillText('SPORTVERSE', 512, 70);
    g.fillStyle = '#9fba98';
    g.fillRect(50, 96, 924, 4);
    g.fillStyle = '#90c592';
    g.fillRect(56, 139, 22, 42);
    g.fillStyle = '#ef976c';
    g.fillRect(946, 139, 22, 42);
    g.fillStyle = '#f3e8cc';
    g.font = 'bold 44px Arial, sans-serif';
    g.fillText('FOREST FC', 245, 174);
    g.fillText('CORAL SC', 780, 174);
    g.font = 'bold 188px Consolas, monospace';
    g.fillStyle = '#fff5cb';
    g.fillText('2', 253, 367);
    g.fillText('1', 768, 367);
    g.fillStyle = '#a0b8a9';
    g.fillRect(499, 289, 26, 12);
    g.fillStyle = '#304f45';
    g.fillRect(45, 394, 934, 70);
    g.fillStyle = '#e7e9cc';
    g.font = 'bold 33px Consolas, monospace';
    g.fillText('2ND HALF   /   67:24', 512, 443);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

export default function Lounge() {
  const geometry = useMemo(buildScenery, []);
  const board = useMemo(() => signTexture(false), []);
  const kiosk = useMemo(() => signTexture(true), []);
  useEffect(() => () => {
    geometry.dispose();
    board.dispose();
    kiosk.dispose();
  }, [geometry, board, kiosk]);
  return <>
    <mesh geometry={geometry} castShadow receiveShadow>
      <meshStandardMaterial vertexColors roughness={0.97} flatShading />
    </mesh>
    <mesh position={[BOARD.x, 3.47, BOARD.z + 0.267]}>
      <planeGeometry args={[5.92, 2.94]} />
      <meshBasicMaterial map={board} toneMapped={false} />
    </mesh>
    <mesh position={[KIOSK.x, 2.44, KIOSK.z + 0.202]}>
      <planeGeometry args={[2.47, 0.55]} />
      <meshBasicMaterial map={kiosk} toneMapped={false} />
    </mesh>
    <mesh rotation={[-Math.PI / 2, 0, 0]} position-y={-0.949} receiveShadow>
      <planeGeometry args={[180, 180]} />
      <shadowMaterial transparent opacity={0.17} />
    </mesh>
  </>;
}
