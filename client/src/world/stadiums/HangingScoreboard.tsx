import { useFrame, useThree } from '@react-three/fiber';
import { useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, Color, CylinderGeometry,
  Euler, ExtrudeGeometry, Matrix4, MeshBasicMaterial, NoBlending, Path, Quaternion, RepeatWrapping, Shape, SRGBColorSpace,
  Texture, Vector3, type Camera, type Material, type Mesh, type OrthographicCamera,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { getClub } from '../../../../shared/clubs';
import { scoreAt, type MatchDefinition } from '../../../../shared/match';
import type { StadiumDefinition } from '../../../../shared/stadiums';
import { placeScreen } from '../../youtube/screenTransform';
import { YouTubeScreenContext } from '../../youtube/YouTubeScreenLayer';
import { youTubeThumbnails } from '../../youtube/youtubeSource';
import { pickFace } from '../../youtube/youtubeSync';
import type { StadiumTheme } from './geometry';

type Point = [number, number, number];

// Clockwise around the outside: each face reads left to right, including the curved corners.
function roundedPerimeter(width: number, depth: number, radius: number) {
  const points: Array<[number, number]> = [];
  const x = width / 2 - radius, z = depth / 2 - radius;
  points.push([-x, depth / 2]);
  for (const [cx, cz, start] of [[x, z, Math.PI / 2], [x, -z, 0], [-x, -z, -Math.PI / 2], [-x, z, -Math.PI]]) {
    for (let step = 0; step <= 10; step++) {
      const angle = start - step * Math.PI / 20;
      points.push([cx + Math.cos(angle) * radius, cz + Math.sin(angle) * radius]);
    }
  }
  return points;
}

function ribbonGeometry(width: number, depth: number, radius: number, height: number) {
  const points = roundedPerimeter(width, depth, radius);
  let length = 0;
  const lengths = points.map((point, index) => {
    if (index) length += Math.hypot(point[0] - points[index - 1][0], point[1] - points[index - 1][1]);
    return length;
  });
  const positions: number[] = [], uv: number[] = [], indices: number[] = [];
  points.forEach(([x, z], index) => {
    positions.push(x, height / 2, z, x, -height / 2, z);
    uv.push(lengths[index] / length * 4, 1, lengths[index] / length * 4, 0);
    if (index < points.length - 1) {
      const offset = index * 2;
      indices.push(offset, offset + 1, offset + 2, offset + 2, offset + 1, offset + 3);
    }
  });
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function structureGeometry(stadium: StadiumDefinition, theme: StadiumTheme) {
  const b = stadium.layout.board, depth = b.depth ?? b.width;
  const bottom = b.centerY - b.height / 2, top = b.centerY + b.height / 2;
  const parts: BufferGeometry[] = [];
  const transform = new Matrix4(), quaternion = new Quaternion(), position = new Vector3();
  function add(source: BufferGeometry, color: string, at: Point = [0, 0, 0], turn: Point = [0, 0, 0]) {
    const geometry = source.index ? source.toNonIndexed() : source;
    if (geometry !== source) source.dispose();
    geometry.deleteAttribute('uv');
    transform.compose(position.set(...at), quaternion.setFromEuler(new Euler(...turn)), new Vector3(1, 1, 1));
    geometry.applyMatrix4(transform);
    const rgb = new Color(color), colors = new Float32Array(geometry.getAttribute('position').count * 3);
    for (let i = 0; i < colors.length; i += 3) { colors[i] = rgb.r; colors[i + 1] = rgb.g; colors[i + 2] = rgb.b; }
    geometry.setAttribute('color', new BufferAttribute(colors, 3));
    parts.push(geometry);
  }
  const box = (at: Point, size: Point, color: string, turn: Point = [0, 0, 0]) => add(new BoxGeometry(...size), color, at, turn);
  function beam(a: Point, b: Point, radius: number, color: string) {
    const from = new Vector3(...a), to = new Vector3(...b), direction = to.clone().sub(from);
    const geometry = new CylinderGeometry(radius, radius, direction.length(), 6);
    geometry.applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), direction.normalize()));
    add(geometry, color, from.add(to).multiplyScalar(0.5).toArray() as Point);
  }
  function roundedSolid(width: number, depth: number, radius: number, height: number, y: number, color: string, hollow = false) {
    const shape = new Shape();
    roundedPerimeter(width, depth, radius).forEach(([x, z], index) => {
      if (index === 0) shape.moveTo(x, -z); else shape.lineTo(x, -z);
    });
    shape.closePath();
    if (hollow) {
      const opening = new Path();
      roundedPerimeter(b.width - 0.6, (b.depth ?? b.width) - 0.6, 1.8).reverse().forEach(([x, z], index) => {
        if (index === 0) opening.moveTo(x, -z); else opening.lineTo(x, -z);
      });
      opening.closePath();
      shape.holes.push(opening);
    }
    const geometry = new ExtrudeGeometry(shape, { depth: height, bevelEnabled: false });
    geometry.rotateX(-Math.PI / 2);
    add(geometry, color, [0, y - height / 2, 0]);
  }
  const dark = '#0b1017', metal = '#263440', edge = '#7f929f';
  // The video faces keep their full 16:9 frame. The rounded crowns sit outside those faces.
  for (const side of [-1, 1]) {
    box([0, b.centerY, side * (depth / 2 + 0.10)], [b.width + 0.40, b.height + 0.12, 0.18], dark);
    box([side * (b.width / 2 + 0.10), b.centerY, 0], [0.18, b.height + 0.12, depth + 0.40], dark);
  }
  roundedSolid(b.width + 4.2, depth + 4.2, 3.7, 1.25, top + 0.78, metal);
  roundedSolid(b.width + 4.4, depth + 4.4, 3.8, 0.16, top + 1.47, edge);
  roundedSolid(b.width + 4.7, depth + 4.7, 3.8, 1.45, bottom - 0.80, dark, true);
  roundedSolid(b.width + 4.9, depth + 4.9, 3.9, 0.16, bottom - 1.58, edge, true);
  // A recessed underside and angled secondary screens replace the old ground supports.
  // Keep the central hub narrow enough that a viewer directly underneath can see
  // the full inward-facing auxiliary pictures, including their upper edges.
  roundedSolid(11, 11, 2.0, 0.30, bottom - 2.30, metal);
  roundedSolid(9, 9, 1.8, 0.14, bottom - 2.52, dark);
  for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
    const sine = Math.sin(yaw), cosine = Math.cos(yaw);
    const at: Point = [sine * 14.0, bottom - 0.75, cosine * 14.0];
    // Build each bezel in local coordinates, then rotate the entire tilted panel.
    const geometry = new BoxGeometry(14.65, 8.48, 0.24);
    geometry.rotateX(1.15); geometry.rotateY(yaw + Math.PI);
    add(geometry, metal, at);
    for (const side of [-1, 1]) {
      const tangentX = cosine * side * 8.3, tangentZ = -sine * side * 8.3;
      beam([tangentX + sine * 10.3, bottom - 2.15, tangentZ + cosine * 10.3],
        [tangentX + sine * 21.2, bottom - 0.18, tangentZ + cosine * 21.2], 0.11, edge);
    }
  }
  // Slim louvres and corner seams make the housing read as a fabricated arena display.
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    add(new CylinderGeometry(0.44, 0.44, b.height + 0.2, 8), metal,
      [sx * (b.width / 2 + 0.68), b.centerY, sz * (depth / 2 + 0.68)]);
  }
  for (let vent = -14; vent <= 14; vent += 2) {
    box([vent, top + 1.55, 0], [0.7, 0.12, 26], '#17232c');
  }
  // Two shallow roof-to-roof trusses carry the display above an entirely open pitch.
  const roofX = stadium.pitch.width / 2 + 9, trussY = top + 10.5;
  for (const z of [-15.5, 15.5]) {
    const path: Point[] = [[-roofX, theme.modern ? 26.0 : 28.1, z], [-21, trussY, z],
      [21, trussY, z], [roofX, theme.modern ? 26.0 : 21.1, z]];
    for (let segment = 0; segment < path.length - 1; segment++) {
      const a = path[segment], end = path[segment + 1];
      beam(a, end, 0.20, edge);
      beam([a[0], a[1] + 1.55, a[2]], [end[0], end[1] + 1.55, end[2]], 0.20, edge);
      const divisions = 5;
      for (let i = 0; i < divisions; i++) {
        const t = i / divisions, next = (i + 1) / divisions;
        const x1 = a[0] + (end[0] - a[0]) * t, y1 = a[1] + (end[1] - a[1]) * t;
        const x2 = a[0] + (end[0] - a[0]) * next, y2 = a[1] + (end[1] - a[1]) * next;
        beam([x1, y1 + (i % 2 ? 1.55 : 0), z], [x2, y2 + (i % 2 ? 0 : 1.55), z], 0.10, '#526675');
      }
    }
  }
  for (const x of [-15.5, 15.5]) {
    beam([x, trussY + 0.6, -15.5], [x, trussY + 0.6, 15.5], 0.16, edge);
    for (const z of [-15.5, 15.5]) {
      beam([x, trussY + 0.4, z], [x, top + 1.65, z], 0.075, '#cad2d4');
      box([x, top + 1.65, z], [1.5, 0.35, 1.5], '#536874');
    }
  }
  const geometry = mergeGeometries(parts)!;
  parts.forEach(part => part.dispose());
  geometry.computeBoundingSphere();
  return geometry;
}

function canvasTexture(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  const context = canvas.getContext('2d')!;
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = RepeatWrapping;
  texture.anisotropy = 4;
  return { canvas, context, texture };
}

function scoreRibbon(match: MatchDefinition) {
  const { context: c, texture } = canvasTexture(4096, 128);
  const home = getClub(match.homeClubId), away = getClub(match.awayClubId);
  function draw(seconds: number) {
    const clock = Math.floor(Math.max(0, seconds) % match.duration);
    const score = scoreAt(clock, match);
    c.fillStyle = '#0b121a'; c.fillRect(0, 0, 4096, 128);
    c.fillStyle = home.color; c.fillRect(0, 0, 1360, 128);
    c.fillStyle = away.color; c.fillRect(2730, 0, 1366, 128);
    c.fillStyle = '#ffffff'; c.textBaseline = 'middle'; c.textAlign = 'center';
    c.font = '700 84px Arial, sans-serif';
    c.fillText(home.name.toUpperCase(), 680, 67, 1210);
    c.fillText(away.name.toUpperCase(), 3413, 67, 1210);
    c.font = '700 106px Arial, sans-serif'; c.fillText(`${score[0]} : ${score[1]}`, 1705, 68);
    c.font = '700 76px monospace';
    c.fillText(`${Math.floor(clock / 60).toString().padStart(2, '0')}:${(clock % 60).toString().padStart(2, '0')}`, 2310, 67);
    c.fillStyle = '#9fb4c8'; c.font = '700 29px Arial, sans-serif'; c.fillText('DEMO', 2615, 69);
    c.fillStyle = '#d7e6ee'; c.fillRect(0, 0, 4096, 3); c.fillRect(0, 125, 4096, 3);
    texture.needsUpdate = true;
  }
  draw(0);
  return { texture, draw };
}

// The cover frame shown on the jumbotron faces that are not carrying the live player.
// maxresdefault is missing for some uploads (YouTube then serves a 120px placeholder).
function useThumbnail(videoId: string | null) {
  const [texture, setTexture] = useState<Texture | null>(null);
  useEffect(() => {
    setTexture(null);
    if (!videoId) return;
    let cancelled = false, created: Texture | null = null;
    function load(urls: string[]) {
      const image = new Image();
      image.crossOrigin = 'anonymous';
      image.onload = () => {
        if (cancelled) return;
        if (image.naturalWidth < 320 && urls.length > 1) { load(urls.slice(1)); return; }
        created = new Texture(image);
        created.colorSpace = SRGBColorSpace;
        created.needsUpdate = true;
        setTexture(created);
      };
      image.onerror = () => { if (!cancelled && urls.length > 1) load(urls.slice(1)); };
      image.src = urls[0];
    }
    load(youTubeThumbnails(videoId));
    return () => { cancelled = true; created?.dispose(); };
  }, [videoId]);
  return texture;
}

const viewer = new Vector3(), look = new Vector3(), normal = new Vector3(), toViewer = new Vector3();

export default function HangingScoreboard({ stadium, match, theme, broadcast, poster, video }: {
  stadium: StadiumDefinition; match: MatchDefinition; theme: StadiumTheme;
  broadcast: Texture | null; poster: Texture; video: HTMLVideoElement | null;
}) {
  const b = stadium.layout.board, depth = b.depth ?? b.width;
  const bottom = b.centerY - b.height / 2, top = b.centerY + b.height / 2;
  const geometry = useMemo(() => structureGeometry(stadium, theme), [stadium, theme]);
  const lower = useMemo(() => ribbonGeometry(b.width + 4.74, depth + 4.74, 3.8, 1.20), [b.width, depth]);
  const upper = useMemo(() => ribbonGeometry(b.width + 4.24, depth + 4.24, 3.7, 0.95), [b.width, depth]);
  const score = useMemo(() => scoreRibbon(match), [match]);
  const branding = useMemo(() => {
    const banner = canvasTexture(4096, 128), badge = canvasTexture(512, 512);
    const c = banner.context;
    c.fillStyle = theme.primary; c.fillRect(0, 0, 4096, 128);
    c.fillStyle = '#ffffff'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = '700 83px Arial, sans-serif'; c.fillText(theme.club, 1730, 67, 2800);
    c.font = '600 40px Arial, sans-serif'; c.fillText('SPORTVERSE', 3560, 67);
    const s = badge.context;
    s.fillStyle = '#101c29'; s.fillRect(0, 0, 512, 512);
    s.strokeStyle = theme.primary; s.lineWidth = 19; s.beginPath(); s.arc(256, 256, 210, 0, Math.PI * 2); s.stroke();
    s.fillStyle = '#edf3f5'; s.textAlign = 'center'; s.textBaseline = 'middle';
    s.font = '700 100px Arial, sans-serif'; s.fillText(getClub(stadium.clubId).shortName, 256, 245, 360);
    s.font = '600 27px Arial, sans-serif'; s.fillText('SPORTVERSE', 256, 330);
    return { banner: banner.texture, badge: badge.texture };
  }, [theme, stadium.clubId]);
  const sampled = useRef({ elapsed: 0, second: -1 });
  useFrame((_, delta) => {
    const state = sampled.current;
    state.elapsed += delta;
    if (state.elapsed < 0.25) return;
    state.elapsed = 0;
    const second = Math.floor(video?.currentTime ?? 0);
    if (second === state.second) return;
    state.second = second;
    score.draw(second);
  });
  useEffect(() => () => {
    geometry.dispose(); lower.dispose(); upper.dispose(); score.texture.dispose();
    branding.banner.dispose(); branding.badge.dispose();
  }, [geometry, lower, upper, score, branding]);
  const faces = useMemo(() => [
    { side: 'near', yaw: 0, distance: depth / 2 + 0.26, width: b.width },
    { side: 'right', yaw: Math.PI / 2, distance: b.width / 2 + 0.26, width: depth },
    { side: 'far', yaw: Math.PI, distance: depth / 2 + 0.26, width: b.width },
    { side: 'left', yaw: -Math.PI / 2, distance: b.width / 2 + 0.26, width: depth },
  ], [b.width, depth]);

  // YouTube mode: one face turns into a transparent cut-out over the DOM player, the rest
  // show the clip's cover frame. Writing alpha 0 with blending off is what makes the
  // canvas see-through there; depth still lets nearer avatars and trusses cover it.
  const screen = useContext(YouTubeScreenContext);
  const youtube = screen.status === 'loading' || screen.status === 'live';
  const live = screen.status === 'live';
  const thumbnail = useThumbnail(youtube ? screen.videoId : null);
  const still = youtube ? thumbnail ?? poster : broadcast ?? poster;
  const cutout = useMemo(() => new MeshBasicMaterial({
    color: '#000000', opacity: 0, blending: NoBlending, fog: false, toneMapped: false,
  }), []);
  useEffect(() => () => cutout.dispose(), [cutout]);
  const faceMeshes = useRef<Array<Mesh | null>>([]);
  const scores = useRef([0, 0, 0, 0]);
  const activeRef = useRef(-1);
  const [activeFace, setActiveFace] = useState(-1);
  const getState = useThree(state => state.get);
  useFrame(({ camera }) => {
    if (!live) {
      if (activeRef.current !== -1) { activeRef.current = -1; setActiveFace(-1); }
      return;
    }
    camera.getWorldPosition(viewer);
    camera.getWorldDirection(look);
    const ortho = (camera as OrthographicCamera).isOrthographicCamera;
    faceMeshes.current.forEach((mesh, index) => {
      if (!mesh) { scores.current[index] = 0; return; }
      mesh.getWorldDirection(normal);
      // An orthographic view looks along one direction; a perspective view looks from a point.
      scores.current[index] = ortho ? -normal.dot(look)
        : normal.dot(mesh.getWorldPosition(toViewer).subVectors(viewer, toViewer).normalize());
    });
    const next = pickFace(scores.current, activeRef.current);
    if (next !== activeRef.current) { activeRef.current = next; setActiveFace(next); }
  });
  // Runs during the WebGL draw, so the DOM player uses exactly this frame's camera.
  const placeOnFace = useMemo(() => faces.map((face, index) =>
    (_renderer: unknown, _scene: unknown, camera: Camera, _geometry: unknown, material: Material) => {
      const layer = screen.layer.current, mesh = faceMeshes.current[index];
      if (material !== cutout || !layer || !mesh) return;
      const { width, height } = getState().size;
      placeScreen(layer, camera, width, height, mesh.matrixWorld, face.width, b.height);
    }), [faces, cutout, screen.layer, getState, b.height]);

  return <group name="hanging-scoreboard" position={[b.x, 0, b.z]}>
    <mesh geometry={geometry} onClick={event => event.stopPropagation()}><meshStandardMaterial vertexColors roughness={0.64} metalness={0.32}/></mesh>
    {faces.map((face, index) => <group key={face.side} rotation-y={face.yaw}>
      <mesh ref={mesh => { faceMeshes.current[index] = mesh; }} name={'match-screen-' + face.side}
        position={[0, b.centerY, face.distance]} onBeforeRender={placeOnFace[index]}>
        <planeGeometry args={[face.width, b.height]}/>
        {live && activeFace === index
          ? <primitive object={cutout} attach="material"/>
          : <meshBasicMaterial key={still.uuid} map={still} toneMapped={false}/>}
      </mesh>
      <group position={[0, bottom - 0.75, 14.0]} rotation-y={Math.PI}>
        <mesh name={'match-screen-under-' + face.side} position={[0, -Math.sin(1.15) * 0.15, Math.cos(1.15) * 0.15]} rotation-x={1.15}>
          <planeGeometry args={[14.0, 7.875]}/>
          <meshBasicMaterial key={still.uuid} map={still} toneMapped={false}/>
        </mesh>
      </group>
    </group>)}
    <mesh name="score-ribbon" geometry={lower} position-y={bottom - 0.80}>
      <meshBasicMaterial map={score.texture} toneMapped={false}/>
    </mesh>
    <mesh name="club-ribbon" geometry={upper} position-y={top + 0.78}>
      <meshBasicMaterial map={branding.banner} toneMapped={false}/>
    </mesh>
    <mesh name="scoreboard-underside-badge" position-y={bottom - 2.60} rotation-x={Math.PI / 2}>
      <planeGeometry args={[8, 8]}/><meshBasicMaterial map={branding.badge} toneMapped={false}/>
    </mesh>
  </group>;
}
