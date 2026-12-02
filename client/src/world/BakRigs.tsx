import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Color, DoubleSide, InstancedMesh, Matrix4, Object3D, type Group, type Mesh } from 'three';
import { BAK_RIG, BAK_SIDES, bakRigs, type BakSide, type BakState } from '../../../shared/bakGame';
import type { Player } from '../../../shared/protocol';
import type { StadiumField } from '../../../shared/stadiums';
import { getClub } from '../../../shared/clubs';
import { bakColors } from '../matchday/bakLook';
import { canvasTexture, FONT } from './venues/pubArt';
import { loadModelGeometries } from './modelGeometry';
import { BAK_MESHES, BAK_MODEL_READY, BAK_MODEL_URL, prepareBakMeshes, type BakMeshes } from './bakModel';
import { THROW_RELEASE_S } from '../player/throwSwing';

/**
 * Placeholder 박터트리기 stands for halftime (docs/BAK-GAME.md): a pole with an arm, a 박 in
 * two halves hinged at the top, the side's throwing line, flying bean bags, a wobble on each
 * hit, and the winner's 박 opening with confetti and a banner. With BAK_MODEL_READY on
 * (bakModel.ts) the teammate's parts (bak_pole, bak_shell_left/right, bak_beanbag) replace the
 * placeholder shapes; the banner, wordmark, lines and confetti stay drawn in code.
 */
const FLIGHT_S = 0.55;
const ARC = 1.4;
const MISS_REST_S = 3;
const BAGS = 48;
const CONFETTI = 160;
const CONFETTI_S = 4.5;
const OPEN_S = 0.45;
const OPEN_ANGLE = 1.15;
const HAND = 1.05;

interface Flight { side: BakSide; from: [number, number, number]; to: [number, number, number]; start: number; hit: boolean; used: boolean }

function wordmark() {
  return canvasTexture(256, 64, c => {
    c.fillStyle = '#ffffff'; c.beginPath(); c.roundRect(4, 6, 248, 52, 24); c.fill();
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `800 38px ${FONT}`;
    const letters: [string, string][] = [['c', '#7a3f1d'], ['o', '#e6332a'], ['u', '#f29a1f'], ['p', '#9bc31c'], ['a', '#3aa9e0'], ['n', '#4d5cbe'], ['g', '#e6332a']];
    const width = letters.reduce((sum, [letter]) => sum + c.measureText(letter).width, 0);
    let x = 128 - width / 2;
    for (const [letter, colour] of letters) {
      const w = c.measureText(letter).width;
      c.fillStyle = colour; c.fillText(letter, x + w / 2, 34); x += w;
    }
  });
}

function bannerTexture(text: string, colour: string) {
  return canvasTexture(512, 128, c => {
    c.fillStyle = '#fffaf0'; c.fillRect(0, 0, 512, 128);
    c.fillStyle = colour; c.fillRect(0, 0, 512, 14); c.fillRect(0, 114, 512, 14);
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `800 60px ${FONT}`; c.fillStyle = '#20130a';
    c.fillText(text, 256, 68, 480);
  });
}

function Stand({ rig, colour, side, state, hits, serverNow, model }: {
  rig: ReturnType<typeof bakRigs>[BakSide]; colour: string; side: BakSide; state: BakState;
  hits: { current: Record<BakSide, number> }; serverNow: () => number; model: BakMeshes | null;
}) {
  const left = useRef<Group>(null!), right = useRef<Group>(null!), shell = useRef<Group>(null!), banner = useRef<Mesh>(null!);
  const mark = useMemo(wordmark, []);
  const won = state.status === 'result' && state.result?.winner === side;
  const clubName = getClub(state.teams[side].clubId).nameKo;
  const flag = useMemo(() => won ? bannerTexture(`${clubName} 승리!`, colour) : null, [won, clubName, colour]);
  useEffect(() => () => { mark.dispose(); }, [mark]);
  useEffect(() => () => { flag?.dispose(); }, [flag]);
  const top = BAK_RIG.height + BAK_RIG.radius;
  useFrame(({ clock }) => {
    const time = clock.elapsedTime;
    // A hit swings the 박 on its rope and fades within a second.
    const since = time - hits.current[side];
    const wobble = since >= 0 && since < 1.2 ? Math.sin(since * 18) * 0.16 * (1 - since / 1.2) : 0;
    shell.current.rotation.x = wobble;
    shell.current.rotation.z = wobble * 0.5;
    const openedFor = won && state.result ? (serverNow() - state.result.at) / 1000 : -1;
    const open = openedFor < 0 ? 0 : Math.min(1, openedFor / OPEN_S);
    const eased = 1 - (1 - open) ** 3;
    // Each half swings its bottom outward about the shared top hinge.
    left.current.rotation.z = -eased * OPEN_ANGLE;
    right.current.rotation.z = eased * OPEN_ANGLE;
    banner.current.visible = open > 0;
    banner.current.position.y = top - 0.45 - eased * 0.9;
    banner.current.scale.y = Math.max(0.05, eased);
  });
  return <group position={[rig.x, 0, rig.z]} name={`bak-${side}`}>
    {/* bak_pole: base, pole and the arm the 박 hangs from (the model keeps its own vertex colours). */}
    {model ? <mesh geometry={model.bak_pole}><meshStandardMaterial vertexColors roughness={0.6}/></mesh> : <>
      <mesh position={[0, 0.06, -BAK_RIG.poleBack]}><boxGeometry args={[BAK_RIG.baseHalf * 2, 0.12, BAK_RIG.baseHalf * 2]}/><meshStandardMaterial color="#3b4350"/></mesh>
      <mesh position={[0, BAK_RIG.poleHeight / 2, -BAK_RIG.poleBack]}><cylinderGeometry args={[0.07, 0.09, BAK_RIG.poleHeight, 12]}/><meshStandardMaterial color="#d9dde3" metalness={0.3} roughness={0.5}/></mesh>
      <mesh position={[0, BAK_RIG.poleHeight - 0.05, -BAK_RIG.poleBack / 2]}><boxGeometry args={[0.08, 0.08, BAK_RIG.poleBack + 0.1]}/><meshStandardMaterial color="#d9dde3"/></mesh>
      <mesh position={[0, (BAK_RIG.poleHeight + top) / 2, 0]}><cylinderGeometry args={[0.012, 0.012, BAK_RIG.poleHeight - top, 6]}/><meshBasicMaterial color="#f2e8d0"/></mesh>
    </>}
    {/* bak_shell_left / bak_shell_right: two halves hinged at the top, opening sideways. The
        model's white areas take the side's colour (vertex colour x team colour). */}
    <group ref={shell} position={[0, top, 0]}>
      <group ref={left}>
        {model ? <mesh geometry={model.bak_shell_left}><meshStandardMaterial color={colour} vertexColors side={DoubleSide} roughness={0.55}/></mesh>
          : <mesh position={[0, -BAK_RIG.radius, 0]}><sphereGeometry args={[BAK_RIG.radius, 28, 18, -Math.PI / 2, Math.PI]}/><meshStandardMaterial color={colour} side={DoubleSide} roughness={0.55}/></mesh>}
        <mesh position={[-0.001, -BAK_RIG.radius, BAK_RIG.radius + 0.004]}><planeGeometry args={[0.62, 0.16]}/><meshBasicMaterial map={mark} transparent toneMapped={false}/></mesh>
      </group>
      <group ref={right}>
        {model ? <mesh geometry={model.bak_shell_right}><meshStandardMaterial color={colour} vertexColors side={DoubleSide} roughness={0.55}/></mesh>
          : <mesh position={[0, -BAK_RIG.radius, 0]}><sphereGeometry args={[BAK_RIG.radius, 28, 18, Math.PI / 2, Math.PI]}/><meshStandardMaterial color={colour} side={DoubleSide} roughness={0.55}/></mesh>}
      </group>
    </group>
    {/* The winner's banner (drawn in code: text needs a texture): drops out of the opened 박. */}
    <mesh ref={banner} position={[0, top - 0.45, 0.05]} visible={false}>
      <planeGeometry args={[1.8, 0.45]}/><meshBasicMaterial map={flag ?? undefined} color={flag ? '#ffffff' : colour} side={DoubleSide} toneMapped={false}/>
    </mesh>
    {/* The throwing line, in the side's colour, BAK_RIG.line metres in front. */}
    <mesh position={[0, 0.025, BAK_RIG.line]} rotation-x={-Math.PI / 2}><planeGeometry args={[BAK_RIG.zoneHalfWidth * 2, 0.14]}/><meshBasicMaterial color={colour} toneMapped={false}/></mesh>
  </group>;
}

export default function BakRigs({ field, stadiumId, state, players, serverNow }: {
  field: StadiumField; stadiumId: string; state: BakState; players: Player[]; serverNow: () => number;
}) {
  const { gl } = useThree();
  const rigs = useMemo(() => bakRigs(field), [field]);
  const colours = bakColors(state, stadiumId);
  const tints = useMemo(() => ({ home: new Color(colours.home), away: new Color(colours.away) }), [colours.home, colours.away]);
  const flights = useRef<Flight[]>([]);
  const seen = useRef(-1);
  const hits = useRef<Record<BakSide, number>>({ home: -Infinity, away: -Infinity });
  const clockNow = useRef(0);
  const bags = useRef<InstancedMesh>(null!), confetti = useRef<InstancedMesh>(null!);
  // The teammate's model once it is switched on (bakModel.ts); the placeholder shapes until it loads or if it fails.
  const [model, setModel] = useState<BakMeshes | null>(null);
  useEffect(() => {
    if (!BAK_MODEL_READY) return;
    let live = true;
    loadModelGeometries(BAK_MODEL_URL, BAK_MESHES).then(meshes => { if (live) setModel(prepareBakMeshes(meshes)); },
      error => console.warn('[model] keeping placeholder stands:', error));
    return () => { live = false; };
  }, []);
  const helper = useMemo(() => new Object3D(), []);
  const hidden = useMemo(() => new Matrix4().makeScale(0, 0, 0), []);
  const positions = useRef(new Map<string, { x: number; z: number }>());
  positions.current = new Map(players.map(player => [player.participantId, player]));

  // New throws (by sequence) become flights from the thrower's hand to the 박, or short of it.
  useEffect(() => {
    if (seen.current < 0) { seen.current = Math.max(0, ...state.throws.map(entry => entry.seq)); return; }
    for (const entry of state.throws) {
      if (entry.seq <= seen.current) continue;
      seen.current = entry.seq;
      const rig = rigs[entry.side];
      const thrower = entry.participantId ? positions.current.get(entry.participantId) : undefined;
      const spread = ((entry.seq * 7919) % 100) / 100 - 0.5;
      const from: [number, number, number] = thrower ? [thrower.x, HAND, thrower.z] : [rig.x + spread * 3, HAND, rig.lineZ + 0.8];
      const to: [number, number, number] = entry.hit
        ? [rig.x + spread * 0.4, BAK_RIG.height, rig.z + BAK_RIG.radius * 0.7]
        : [rig.x + Math.sign(entry.offset || 1) * (0.9 + Math.abs(spread)), 0.05, rig.z + 0.6 + spread];
      // A fan's bag leaves the hand on the arm's forward swing; the virtual participant has no arm.
      flights.current = [...flights.current, { side: entry.side, from, to, start: clockNow.current + (entry.participantId ? THROW_RELEASE_S : 0), hit: entry.hit, used: false }].slice(-BAGS);
    }
  }, [state.throws, rigs]);

  const winner = state.status === 'result' ? state.result?.winner ?? null : null;
  const burstAt = winner && state.result ? state.result.at : null;
  useEffect(() => {
    gl.domElement.dataset.bak = state.status;
    gl.domElement.dataset.bakOpen = winner ?? '';
    gl.domElement.dataset.bakModel = model ? 'blender' : 'code';
  }, [gl, state.status, winner, model]);
  useEffect(() => () => {
    for (const key of ['bak', 'bakOpen', 'bakFlights', 'bakModel']) delete gl.domElement.dataset[key];
  }, [gl]);
  const confettiSeeds = useMemo(() => Array.from({ length: CONFETTI }, (_, index) => {
    const random = (n: number) => ((Math.sin(index * 12.9898 + n * 78.233) * 43758.5453) % 1 + 1) % 1;
    return { angle: random(1) * Math.PI * 2, up: 2.5 + random(2) * 3, out: 0.8 + random(3) * 2.2, spin: random(4) * 9, colour: new Color().setHSL(random(5), 0.85, 0.6) };
  }), []);
  useEffect(() => {
    confettiSeeds.forEach((seed, index) => confetti.current.setColorAt(index, seed.colour));
    if (confetti.current.instanceColor) confetti.current.instanceColor.needsUpdate = true;
  }, [confettiSeeds]);

  useFrame(({ clock }) => {
    const time = clock.elapsedTime;
    clockNow.current = time;
    let shown = 0;
    flights.current.forEach((flight, index) => {
      const t = (time - flight.start) / FLIGHT_S;
      if (t >= 1 && !flight.used) { flight.used = true; if (flight.hit) hits.current[flight.side] = time; }
      const gone = flight.hit ? t >= 1 : t >= 1 + MISS_REST_S / FLIGHT_S;
      if (t < 0 || gone) { bags.current.setMatrixAt(index, hidden); return; }
      const k = Math.min(1, t);
      helper.position.set(flight.from[0] + (flight.to[0] - flight.from[0]) * k,
        flight.from[1] + (flight.to[1] - flight.from[1]) * k + ARC * 4 * k * (1 - k),
        flight.from[2] + (flight.to[2] - flight.from[2]) * k);
      helper.rotation.set(k * 6, k * 4, 0);
      helper.scale.setScalar(1);
      helper.updateMatrix();
      bags.current.setMatrixAt(index, helper.matrix);
      bags.current.setColorAt(index, tints[flight.side]);
      shown++;
    });
    for (let index = flights.current.length; index < BAGS; index++) bags.current.setMatrixAt(index, hidden);
    bags.current.instanceMatrix.needsUpdate = true;
    if (bags.current.instanceColor) bags.current.instanceColor.needsUpdate = true;
    gl.domElement.dataset.bakFlights = String(shown);

    // Confetti from the winner's 박, falling and spinning for a few seconds after it opens.
    const elapsed = burstAt === null ? -1 : (serverNow() - burstAt) / 1000;
    const origin = winner ? rigs[winner] : undefined;
    confettiSeeds.forEach((seed, index) => {
      if (!origin || elapsed < 0 || elapsed > CONFETTI_S) { confetti.current.setMatrixAt(index, hidden); return; }
      const drift = seed.out * Math.min(elapsed, 1.2);
      helper.position.set(origin.x + Math.cos(seed.angle) * drift, Math.max(0.03, BAK_RIG.height + seed.up * elapsed - 4.2 * elapsed * elapsed * 0.5 - elapsed * 0.6),
        origin.z + Math.sin(seed.angle) * drift);
      helper.rotation.set(seed.spin * elapsed, seed.spin * 0.7 * elapsed, 0);
      helper.scale.setScalar(1);
      helper.updateMatrix();
      confetti.current.setMatrixAt(index, helper.matrix);
    });
    confetti.current.instanceMatrix.needsUpdate = true;
  });

  return <group name="bak-rigs">
    {BAK_SIDES.map(side => <Stand key={side} rig={rigs[side]} side={side} colour={colours[side]} state={state} hits={hits} serverNow={serverNow} model={model}/>)}
    {/* bak_beanbag: one instanced batch; a model bag keeps its shading as vertex colour x side colour. */}
    <instancedMesh key={model ? 'model-bags' : 'code-bags'} ref={bags} args={[model?.bak_beanbag, undefined, BAGS]} frustumCulled={false}>
      {!model && <boxGeometry args={[0.13, 0.07, 0.13]}/>}<meshStandardMaterial vertexColors={Boolean(model)} roughness={0.9}/>
    </instancedMesh>
    <instancedMesh ref={confetti} args={[undefined, undefined, CONFETTI]} frustumCulled={false}>
      <planeGeometry args={[0.14, 0.09]}/><meshBasicMaterial side={DoubleSide} toneMapped={false}/>
    </instancedMesh>
  </group>;
}
