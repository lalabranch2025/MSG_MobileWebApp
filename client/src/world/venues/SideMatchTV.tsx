import { useEffect, useMemo } from 'react';
import { SRGBColorSpace, VideoTexture } from 'three';
import type { MatchDefinition } from '../../../../shared/match';
import type { ScreenPlacement } from './WallScreen';
import { canvasTexture, FONT } from './pubArt';

/**
 * A pub side TV showing another demo match, silent, on its own video element. It follows the
 * room clock like the main screen: the playback position is (server time − room start) within
 * the match loop, corrected whenever it drifts more than half a second.
 */
export default function SideMatchTV({ screen, match, startedAt, serverNow }: {
  screen: ScreenPlacement; match: MatchDefinition; startedAt?: number; serverNow?: () => number;
}) {
  const video = useMemo(() => {
    const element = document.createElement('video');
    Object.assign(element, { src: match.src, muted: true, loop: true, playsInline: true, preload: 'auto', crossOrigin: 'anonymous' });
    element.setAttribute('muted', '');
    element.dataset.sideMatch = match.id;
    return element;
  }, [match.src, match.id]);
  const texture = useMemo(() => {
    const created = new VideoTexture(video);
    created.colorSpace = SRGBColorSpace;
    return created;
  }, [video]);
  const caption = useMemo(() => canvasTexture(512, 64, c => {
    c.fillStyle = '#101a29'; c.fillRect(0, 0, 512, 64);
    c.fillStyle = '#e6edf3'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `700 30px ${FONT}`;
    c.fillText(`다른 경기 · ${match.homeKo} vs ${match.awayKo} · 소리 없음`, 256, 34, 490);
  }), [match.homeKo, match.awayKo]);
  // In the lobby preview there is no room clock; the TV simply plays its loop.
  useEffect(() => {
    const sync = () => {
      const time = startedAt !== undefined && serverNow ? ((serverNow() - startedAt) / 1000) % match.duration : video.currentTime;
      if (Number.isFinite(time) && Math.abs(video.currentTime - time) > 0.5) video.currentTime = Math.max(0, time);
      if (video.paused) void video.play().catch(() => undefined);
    };
    sync();
    const timer = window.setInterval(sync, 1000);
    return () => { window.clearInterval(timer); video.pause(); };
  }, [video, startedAt, serverNow, match.duration]);
  useEffect(() => () => { texture.dispose(); caption.dispose(); video.removeAttribute('src'); video.load(); }, [video, texture, caption]);
  return <group name="venue-side-match" position={[screen.x, screen.y, screen.z]} rotation-y={screen.yaw} userData={{ matchId: match.id }}>
    <mesh position-z={-0.03}>
      <boxGeometry args={[screen.width + 0.12, screen.height + 0.12, 0.05]}/><meshStandardMaterial color="#111317" roughness={0.6}/>
    </mesh>
    <mesh name="venue-side-screen"><planeGeometry args={[screen.width, screen.height]}/><meshBasicMaterial map={texture} toneMapped={false}/></mesh>
    <mesh position-y={-screen.height / 2 - 0.1}><planeGeometry args={[screen.width, screen.width / 8]}/><meshBasicMaterial map={caption} toneMapped={false}/></mesh>
  </group>;
}
