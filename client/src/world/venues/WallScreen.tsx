import { useEffect, useMemo } from 'react';
import { CanvasTexture, SRGBColorSpace, VideoTexture } from 'three';

export interface ScreenPlacement { x: number; y: number; z: number; yaw: number; width: number; height: number }

function standby(title: string, subtitle: string) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024; canvas.height = 576;
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#142233'; c.fillRect(0, 0, 1024, 576);
  c.fillStyle = '#e6edf3'; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.font = '800 92px Arial, "Malgun Gothic", sans-serif'; c.fillText(title, 512, 250, 940);
  c.font = '500 40px Arial, "Malgun Gothic", sans-serif'; c.fillText(subtitle, 512, 360, 940);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

/**
 * Wall-mounted TVs. Every screen shares one VideoTexture of the room's HTML
 * video, so the main screen, side TVs and focus view always show the same frame.
 */
export default function WallScreens({ screens, video, inRoom, title, subtitle }: {
  screens: readonly ScreenPlacement[]; video: HTMLVideoElement | null; inRoom: boolean; title: string; subtitle: string;
}) {
  const broadcast = useMemo(() => {
    if (!video || !inRoom) return null;
    const texture = new VideoTexture(video);
    texture.colorSpace = SRGBColorSpace;
    return texture;
  }, [video, inRoom]);
  const idle = useMemo(() => standby(title, subtitle), [title, subtitle]);
  useEffect(() => () => broadcast?.dispose(), [broadcast]);
  useEffect(() => () => idle.dispose(), [idle]);
  return <group name="venue-screens">
    {screens.map((screen, index) => <group key={index} position={[screen.x, screen.y, screen.z]} rotation-y={screen.yaw}>
      <mesh position-z={-0.03}>
        <boxGeometry args={[screen.width + 0.12, screen.height + 0.12, 0.05]}/><meshStandardMaterial color="#111317" roughness={0.6}/>
      </mesh>
      <mesh name={index === 0 ? 'venue-main-screen' : 'venue-side-screen'}>
        <planeGeometry args={[screen.width, screen.height]}/><meshBasicMaterial map={broadcast ?? idle} toneMapped={false}/>
      </mesh>
    </group>)}
  </group>;
}
