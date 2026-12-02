import { Canvas, useFrame, useThree } from '@react-three/fiber';
import type { TableOrder } from '../../../shared/venueOrders';
import type { PubState } from '../../../shared/pubGames';
import { bakLayout, type BakState } from '../../../shared/bakGame';
import { Component, lazy, Suspense, useContext, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { NeutralToneMapping, PMREMGenerator } from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { type Seat } from '../../../shared/seats';
import type { BallSnapshot, ChatMessage, MoveRequest, Player, Pose } from '../../../shared/protocol';
import Football from './Football';
import Goals from './stadiums/Goals';
import { Avatar, type PortraitPose } from '../player/Avatar';
import type { PhotographerCapture } from '../matchday/photographer';
import { photographWaterfront } from './waterfrontPortrait';
import { AvatarBatchContext, AvatarBatches, type AvatarBatchRegistry } from '../player/avatarBatches';
import { useChatBubbles } from '../player/useChatBubbles';
import { useLocalMovement } from '../player/useLocalMovement';
import { CameraRig } from './CameraRig';
import { FriendDirection } from './FriendDirection';
import Lounge from './Lounge';

import type { StadiumDefinition } from '../../../shared/stadiums';
import type { MatchDefinition } from '../../../shared/match';
import type { AtmospherePhase, AtmosphereQuality, StaffRole, StaffSpec } from '../../../shared/stadiumAtmosphere';
import StadiumAtmosphere from './atmosphere/StadiumAtmosphere';
import { MatchdayPlaces } from './MatchdayPlaces';
import PlazaStalls from './stadiums/PlazaStalls';
import { PlazaNpcFocus } from './PlazaNpcFocus';
import type { PlazaStallId } from '../../../shared/plazaStalls';
import type { Destination } from '../matchday/MatchdayHub';
import { fanPropsFor, isMatchdayStadium } from '../../../shared/matchday';
import AdBoards from './stadiums/AdBoards';
import { YouTubeScreenContext } from '../youtube/YouTubeScreenLayer';

// The pub's front in a stadium city square; loaded only for stadiums with a city.
const PubFront = lazy(() => import('./venues/PubFront'));
// Halftime 박터트리기 stands; loaded the first time a stadium room's game opens.
const BakRigs = lazy(() => import('./BakRigs'));

interface WorldProps {
  stadium: StadiumDefinition;
  match: MatchDefinition;
  video: HTMLVideoElement | null;
  watching: boolean;
  serverNow: () => number;
  players: Player[];
  ball: RefObject<BallSnapshot | null>;
  messages: ChatMessage[];
  selfId: string | null;
  onMove: (pose: MoveRequest) => void;
  onSit: (seatId: string) => void;
  input: RefObject<{ x: number; z: number }>;
  sprint: RefObject<boolean>;
  overview: boolean;
  firstPerson: boolean;
  touchSensitivity: number;
  boardLookRequest: number;
  previewSeat?: Seat;
  locatedFriend?: Player;
  correction?: (Pose & { sequence: number }) | null;
  onReady?: () => void;
  atmosphereQuality?: AtmosphereQuality;
  quiet?: boolean;
  phase?: AtmospherePhase;
  /** Server time the room entered `phase`; drives the kick-off ad takeover. */
  phaseChangedAt?: number;
  photographerPosing?: boolean;
  ritualAt?: number;
  onInteract?: (role: StaffRole | PlazaStallId) => void;
  nearNpc?: StaffSpec;
  onNpcFocus: (npc: StaffSpec | null) => void;
  stallShortcut?: PlazaStallId;
  destination?: Destination;
  capture?: RefObject<(() => Promise<Blob | null>) | null>;
  photographerCapture?: RefObject<PhotographerCapture | null>;
  tableOrders?: readonly TableOrder[];
  pubState?: PubState | null;
  bakState?: BakState | null;
  roomStartedAt?: number;
}

// Scene light balance. The environment adds direction-dependent ambient light to
// MeshStandardMaterial (walls, stair risers and undersides read apart); the crowd and crew
// use MeshLambertMaterial, which ignores scene.environment, so the hemisphere stays close
// to its earlier 1.04 for them. Screens, signage and unlit city blocks use toneMapped={false}.
const LIGHTING = { environment: 0.15, hemisphere: 1.0, key: 1.4, fill: 0.42 };

/** Neutral studio lighting rendered once per canvas on the GPU; no image download. */
function SceneEnvironment() {
  const { gl, scene, invalidate } = useThree();
  useEffect(() => {
    const pmrem = new PMREMGenerator(gl), room = new RoomEnvironment();
    const target = pmrem.fromScene(room, 0.04);
    room.dispose();
    pmrem.dispose();
    scene.environment = target.texture;
    scene.environmentIntensity = LIGHTING.environment;
    invalidate();
    return () => { scene.environment = null; target.dispose(); };
  }, [gl, scene, invalidate]);
  return null;
}

function Scene({ stadium, match, players, messages, selfId, onMove, onSit, input, sprint, overview, firstPerson, touchSensitivity, boardLookRequest, previewSeat, locatedFriend, photographerPosing,
  correction, onReady, labelLayer, video, watching, serverNow, ball, onDprChange, atmosphereQuality = 'auto', quiet = false, phase = 'pre', phaseChangedAt, ritualAt, onInteract, nearNpc, onNpcFocus, stallShortcut, destination, capture, photographerCapture, tableOrders, pubState, bakState, roomStartedAt }:
  WorldProps & { labelLayer: RefObject<HTMLDivElement>; onDprChange: (dpr: number) => void }) {
  const frameBudget = useRef({ seconds: 0, frames: 0 });
  const { gl, scene, camera } = useThree();
  useEffect(() => {
    if (!capture) return;
    // Capture immediately after drawing, without retaining every WebGL frame buffer.
    capture.current = () => new Promise(resolve => {
      try { gl.render(scene, camera); gl.domElement.toBlob(resolve, 'image/png'); }
      catch { resolve(null); }
    });
    return () => { capture.current = null; };
  }, [capture, gl, scene, camera]);
  const self = players.find(p => p.id === selfId);
  const portraitPoses = useMemo(() => new Map<string, PortraitPose>(), []);
  const district = stadium.layout.cityDistrict;
  useEffect(() => {
    if (!photographerCapture || !self || !district) return;
    photographerCapture.current = group => photographWaterfront(gl, scene, camera, players, self, group, district.square.x, portraitPoses);
    return () => { photographerCapture.current = null; };
  }, [photographerCapture, gl, scene, camera, players, self, district, portraitPoses]);
  // Shared by the avatars (writers) and their batched meshes (drawers) in this canvas.
  const avatarBatches = useMemo<AvatarBatchRegistry>(() => ({ slots: new Map(), batches: new Map() }), []);
  const bubbles = useChatBubbles(messages, watching ? null : selfId, serverNow);
  const seat = self?.seatId ? stadium.layout.seatById.get(self.seatId) : undefined;
  // At halftime the 박 poles stand on the pitch; the server validates moves against the same layout.
  const halftimeStands = phase === 'halftime' && isMatchdayStadium(stadium.id) && Boolean(stadium.layout.field);
  const walkLayout = useMemo(() => halftimeStands ? bakLayout(stadium.layout) : stadium.layout, [halftimeStands, stadium.layout]);
  // 박터트리기: when each fan's newest throw reached this screen, so their avatar swings its arm.
  const bakThrows = useRef(new Map<string, number>());
  const bakSeen = useRef(-1);
  useEffect(() => {
    if (!bakState) { bakSeen.current = -1; return; }
    const throws = bakState.throws;
    // The first state only sets the mark: throws made before this screen arrived are not replayed.
    if (bakSeen.current < 0) { bakSeen.current = Math.max(0, ...throws.map(entry => entry.seq)); return; }
    for (const entry of throws) {
      if (entry.seq <= bakSeen.current) continue;
      bakSeen.current = entry.seq;
      if (entry.participantId) bakThrows.current.set(entry.participantId, performance.now());
    }
  }, [bakState, bakState?.throws]);
  const { pose, orbitHeading, updateMovement } = useLocalMovement({
    layout: walkLayout, self, selfId, enabled: !watching && !seat, input, sprint, correction, onMove,
  });

  useFrame(({ camera, viewport, gl }, delta) => {
    // Give slower GPUs headroom for video decoding while keeping UI and text at native resolution.
    if (self && !watching && !document.hidden && delta < 1) {
      const sample = frameBudget.current;
      sample.seconds += delta;
      sample.frames++;
      if (sample.seconds >= 2) {
        const frameMs = 1000 * sample.seconds / sample.frames;
        gl.domElement.dataset.frameMs = frameMs.toFixed(1);
        gl.domElement.dataset.drawCalls = String(gl.info.render.calls);
        gl.domElement.dataset.triangles = String(gl.info.render.triangles);
        const atmosphere = scene.getObjectByName('stadium-atmosphere');
        const crowd = scene.getObjectByName('stadium-crowd');
        gl.domElement.dataset.crowdQuality = String(atmosphere?.userData.quality ?? 'off');
        gl.domElement.dataset.crowdNear = String(crowd?.userData.nearCount ?? 0);
        gl.domElement.dataset.crowdFar = String(crowd?.userData.farCount ?? 0);
        gl.domElement.dataset.crowdReaction = String(crowd?.userData.reaction ?? 'ambient');
        gl.domElement.dataset.crowdPopulated = String(crowd?.userData.populated ?? 0);
        gl.domElement.dataset.crowdHeld = String(crowd?.userData.heldSeats ?? 0);
        gl.domElement.dataset.crowdAway = String(crowd?.userData.awayFans ?? 0);
        const crew = scene.getObjectByName('stadium-crew');
        gl.domElement.dataset.crewCount = String(crew?.userData.crewCount ?? 0);
        gl.domElement.dataset.crewVisible = String(crew?.userData.visibleCount ?? 0);
        const maxDpr = Math.min(window.devicePixelRatio || 1, 1.5);
        // Keep the existing severe-slowdown threshold: reducing resolution at
        // 18.5 ms did not improve the measured 20-player workload.
        if (frameMs > 42 && viewport.dpr > 0.75) onDprChange(Math.max(0.75, viewport.dpr - 0.25));
        if (frameMs < 18 && viewport.dpr < maxDpr) onDprChange(Math.min(maxDpr, viewport.dpr + 0.25));
        sample.seconds = 0;
        sample.frames = 0;
      }
    }
    updateMovement(camera, delta);
  }, -2);

  return <>
    <CameraRig stadium={stadium} key={self?.id ?? 'preview'} pose={pose} joined={!!self} overview={overview} firstPerson={firstPerson}
      touchSensitivity={touchSensitivity} boardLookRequest={boardLookRequest}
      watching={watching} orbitHeading={orbitHeading} seat={seat} jumpAt={self?.jumpAt ?? null} serverNow={serverNow} />
    <color attach="background" args={['#101d32']} />
    {/* Small places get short fog so distant background never shows through the indoor walls. */}
    <fog attach="fog" args={['#152941', stadium.id === 'north-end' ? 29 : stadium.kind === 'venue' ? 40 : 175,
      stadium.id === 'north-end' ? 78 : stadium.kind === 'venue' ? 140 : 440]} />
    <SceneEnvironment />
    <hemisphereLight args={['#c7dbff', '#788ba5', LIGHTING.hemisphere]} />
    <directionalLight position={[-13, 22, 11]} intensity={LIGHTING.key} color="#d3e3ff" />
    <directionalLight position={[2, 5, -9]} intensity={LIGHTING.fill} color="#85b3ff" />
    <Lounge stadium={stadium} match={match} onReady={onReady} video={video} inRoom={!!self} onSit={self && !watching && !seat ? onSit : undefined} previewSeat={previewSeat} players={players} tableOrders={tableOrders} serverNow={serverNow} pubState={pubState} roomStartedAt={roomStartedAt} />
    {stadium.layout.field && <AdBoards stadium={stadium} phase={phase} phaseChangedAt={phaseChangedAt} watching={watching} field={stadium.layout.field} match={match} video={video} players={players} selfId={selfId} pose={pose} serverNow={serverNow}/>}
    <StadiumAtmosphere stadium={stadium} players={players} selfId={selfId} video={video} phase={phase} quality={atmosphereQuality} quiet={quiet} onInteract={onInteract} ritualAt={ritualAt} serverNow={serverNow} labelLayer={labelLayer} destination={destination} photographerPosing={photographerPosing}
      applauseAt={bakState?.status === 'result' && bakState.result?.winner ? bakState.result.at : undefined}/>
    {nearNpc && self && <PlazaNpcFocus npc={nearNpc} player={self} onChange={onNpcFocus}/>}
    {stadium.layout.cityDistrict && <MatchdayPlaces destination={destination} labelLayer={labelLayer}/>}
    {stadium.layout.cityDistrict && <PlazaStalls stadiumId={stadium.id} players={players} selfId={selfId} shortcut={stallShortcut} onInteract={watching ? undefined : onInteract} labelLayer={labelLayer}/>}
    {stadium.layout.cityDistrict && <Suspense fallback={null}><PubFront pub={stadium.layout.cityDistrict.pubDoor}/></Suspense>}
    {stadium.layout.goals && <Goals goals={stadium.layout.goals} ball={ball} serverNow={serverNow}/>}
    {self && stadium.layout.field && bakState && bakState.status !== 'closed' && isMatchdayStadium(stadium.id) && <Suspense fallback={null}>
      <BakRigs field={stadium.layout.field} stadiumId={stadium.id} state={bakState} players={players} serverNow={serverNow}/>
    </Suspense>}
    {self && stadium.layout.field && <Football ball={ball} serverNow={serverNow}/>}
    {!watching && self && locatedFriend && <FriendDirection layout={stadium.layout} seat={locatedFriend.seatId ? stadium.layout.seatById.get(locatedFriend.seatId) : undefined} player={locatedFriend} pose={pose} labelLayer={labelLayer} />}
    <AvatarBatches players={players} registry={avatarBatches} stadiumId={stadium.id}/>
    <AvatarBatchContext.Provider value={avatarBatches}>
      {players.map(player => <Avatar layout={stadium.layout} kit={fanPropsFor(player.team, stadium.id)} seat={player.seatId ? stadium.layout.seatById.get(player.seatId) : undefined} key={player.id} player={player} serverNow={serverNow} labelLayer={labelLayer}
        hidden={firstPerson && !overview && player.id === selfId} portraitPoses={district ? portraitPoses : undefined}
        bubble={watching ? undefined : bubbles.get(player.id)} localPose={player.id === selfId ? pose : undefined} throws={bakThrows} />)}
    </AvatarBatchContext.Provider>
  </>;
}

function GraphicsError() {
  return <p role="alert" style={{ padding: 24, color: '#20463e', background: '#e8f0e6' }}>
    이 브라우저에서 3D 화면을 열 수 없습니다. 브라우저의 그래픽 가속을 켠 뒤 새로고침해 주세요.
  </p>;
}
class GraphicsBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? <GraphicsError /> : this.props.children; }
}

export default function World(props: WorldProps) {
  // Guests already in the room may mount before Fiber connects its event target.
  const labelLayer = useRef<HTMLDivElement>(null!);
  // Canvas.configure reapplies its dpr prop on React updates. Keep the adaptive
  // value here so incoming player snapshots cannot reset it to the device DPR.
  const [dpr, setDpr] = useState(() => Math.max(1, Math.min(window.devicePixelRatio || 1, 1.5)));
  // The scene background is drawn opaque, so the alpha canvas only shows through where the
  // jumbotron cut-out reveals the YouTube player layered beneath this element.
  const screen = useContext(YouTubeScreenContext);
  return <div ref={labelLayer} aria-label="스포츠 라운지 3D 월드" data-preview-seat={props.previewSeat?.id} data-stadium-id={props.stadium.id}
    style={{ width: '100%', height: '100%', position: 'relative', background: screen.status === 'live' ? 'transparent' : '#101d32' }}>
    <GraphicsBoundary>
      <Canvas key={props.stadium.id} orthographic camera={{ position: [13, 17, 22], zoom: 24, near: 0.1, far: props.stadium.id === 'north-end' ? 130 : 550 }}
        frameloop={props.watching ? 'never' : props.players.length ? 'always' : 'demand'} dpr={dpr}
        // Neutral tone mapping keeps the existing palette below ~0.76 and only rolls off highlights.
        gl={{ antialias: true, alpha: true, toneMapping: NeutralToneMapping }}
        fallback={<GraphicsError />}>
        <Scene {...props} labelLayer={labelLayer} onDprChange={setDpr} />
      </Canvas>
    </GraphicsBoundary>
  </div>;
}
