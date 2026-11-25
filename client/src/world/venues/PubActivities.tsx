import { useEffect, useMemo } from 'react';
import { CanvasTexture, SRGBColorSpace } from 'three';
import { getClub } from '../../../../shared/clubs';
import type { Player } from '../../../../shared/protocol';
import { PUB_SCARF_SLOTS } from '../../../../shared/pub';
import { dartsTotals, QUIZ_QUESTIONS, type PubState } from '../../../../shared/pubGames';
import type { IndoorSpec } from '../../../../shared/venues';
import { noNpcRaycast } from '../atmosphere/npcGeometry';

const FONT = 'Arial, "Malgun Gothic", sans-serif';
const LETTERS = ['A', 'B', 'C', 'D'];

function liveCanvas(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace; texture.anisotropy = 4;
  return { canvas, texture };
}

function chalkFrame(c: CanvasRenderingContext2D, width: number, height: number) {
  c.fillStyle = '#1f2a26'; c.fillRect(0, 0, width, height);
  c.strokeStyle = '#6b4a2f'; c.lineWidth = 18; c.strokeRect(9, 9, width - 18, height - 18);
  c.textBaseline = 'middle';
}

// Wrap Korean or English text to the board width; Korean wraps at any character.
function wrap(c: CanvasRenderingContext2D, text: string, maxWidth: number) {
  const lines: string[] = [];
  let line = '';
  for (const char of text) {
    if (c.measureText(line + char).width > maxWidth && line) { lines.push(line); line = char.trimStart(); } else line += char;
  }
  return line ? [...lines, line] : lines;
}

/**
 * The quiz board on the east wall: the question and options while a quiz runs, the final
 * scores after it, and otherwise the pub's line for the demo with the rounds bought so far.
 */
function drawQuizBoard(c: CanvasRenderingContext2D, state: PubState | null | undefined, label: (id: string) => string) {
  const width = 512, height = 384;
  chalkFrame(c, width, height);
  c.textAlign = 'center';
  const quiz = state?.quiz;
  if (quiz && quiz.phase !== 'done') {
    const question = QUIZ_QUESTIONS[quiz.questions[quiz.current]];
    c.fillStyle = '#ffd36e'; c.font = `800 30px ${FONT}`; c.fillText(`HALF-TIME QUIZ  ${quiz.current + 1}/${quiz.questions.length}`, width / 2, 46);
    c.fillStyle = '#ffffff'; c.font = `700 25px ${FONT}`;
    wrap(c, question.text, width - 70).slice(0, 2).forEach((line, index) => c.fillText(line, width / 2, 92 + index * 32));
    c.textAlign = 'left'; c.font = `600 23px ${FONT}`;
    question.options.forEach((option, index) => {
      const correct = quiz.revealed[quiz.current] === index;
      c.fillStyle = correct ? '#7fe0a8' : '#e9efe9';
      c.fillText(`${LETTERS[index]}. ${option}${correct ? '  ✓' : ''}`, 56, 170 + index * 34);
    });
    const top = Object.entries(quiz.scores).sort((a, b) => b[1] - a[1]).slice(0, 3);
    c.textAlign = 'center'; c.fillStyle = '#b9c9c0'; c.font = `500 19px ${FONT}`;
    c.fillText(top.length ? top.map(([id, score]) => `${label(id)} ${score}`).join(' · ') : '앉은 테이블이 한 팀', width / 2, 330);
    return;
  }
  if (quiz) {
    c.fillStyle = '#ffd36e'; c.font = `800 32px ${FONT}`; c.fillText('QUIZ 최종 점수', width / 2, 56);
    const rows = Object.entries(quiz.scores).sort((a, b) => b[1] - a[1]).slice(0, 6);
    c.font = `700 26px ${FONT}`;
    rows.forEach(([id, score], index) => { c.fillStyle = index === 0 ? '#ffe9a8' : '#ffffff'; c.fillText(`${label(id)}  ${score}점`, width / 2, 108 + index * 40); });
    if (!rows.length) { c.fillStyle = '#b9c9c0'; c.fillText('답한 팀이 없었어요', width / 2, 160); }
    return;
  }
  const lines: [string, number, string][] = [['THE CORNER FLAG', 38, '#f4e9c8'], ['영국 펍에서도 못 보는', 32, '#ffffff'], ['토요일 3시 경기,', 32, '#ffffff'],
    ['여기선 생중계', 38, '#ffd36e'], ['쿠팡플레이 시연 · 실제 중계 아님', 20, '#b9c9c0']];
  lines.forEach(([text, size, color], index) => { c.fillStyle = color; c.font = `700 ${size}px ${FONT}`; c.fillText(text, width / 2, 50 + index * 48); });
  const counts = new Map<string, number>();
  for (const round of state?.rounds ?? []) counts.set(round.tableId, (counts.get(round.tableId) ?? 0) + 1);
  if (counts.size) {
    c.fillStyle = '#b9e3c8'; c.font = `600 20px ${FONT}`;
    c.fillText('라운드 · ' + [...counts].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([id, n]) => `${label(id)} ${n}`).join(' · '), width / 2, 330);
  }
}

function drawDartsBoard(c: CanvasRenderingContext2D, state: PubState | null | undefined, name: (id: string) => string) {
  const width = 256, height = 320;
  chalkFrame(c, width, height);
  c.textAlign = 'center'; c.fillStyle = '#ffd36e'; c.font = `800 30px ${FONT}`; c.fillText('DARTS', width / 2, 40);
  const darts = state?.darts;
  if (!darts) { c.fillStyle = '#b9c9c0'; c.font = `600 18px ${FONT}`; c.fillText('두 사람이 오체 선 뒤에서', width / 2, 140); c.fillText('참가하면 시작', width / 2, 168); return; }
  const totals = dartsTotals(darts);
  darts.players.forEach((id, index) => {
    const y = 96 + index * 96;
    c.fillStyle = darts.winner === id ? '#ffe9a8' : '#ffffff'; c.font = `700 22px ${FONT}`; c.fillText(name(id), width / 2, y, width - 40);
    c.fillStyle = '#e9efe9'; c.font = `600 20px ${FONT}`;
    c.fillText(darts.throws.filter(entry => entry.participantId === id).map(entry => entry.score).join(' · ') || '-', width / 2, y + 30);
    c.fillStyle = '#7fe0a8'; c.font = `800 22px ${FONT}`; c.fillText(String(totals[index] ?? 0), width / 2, y + 58);
  });
  if (darts.finishedAt !== undefined) {
    c.fillStyle = '#ffd36e'; c.font = `700 20px ${FONT}`;
    c.fillText(darts.stopped ? '중단' : darts.winner ? `${name(darts.winner)} 승리` : '무승부', width / 2, 296, width - 30);
  }
}

// A fan's scarf with a small name tag, so the pub visibly fills with the room's own colours.
function FanScarf({ x, y, z, colors, name }: { x: number; y: number; z: number; colors: readonly string[]; name: string }) {
  const tag = useMemo(() => {
    const { canvas, texture } = liveCanvas(256, 64);
    const c = canvas.getContext('2d')!;
    c.fillStyle = '#f4f1ea'; c.fillRect(0, 0, 256, 64);
    c.fillStyle = '#1f2a26'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `700 34px ${FONT}`; c.fillText(name, 128, 34, 236);
    texture.needsUpdate = true;
    return texture;
  }, [name]);
  useEffect(() => () => tag.dispose(), [tag]);
  return <group name="pub-fan-scarf" position={[x, y, z]}>
    {colors.map((color, index) => <mesh key={index} position-y={-0.06 - index * 0.12} raycast={noNpcRaycast}>
      <boxGeometry args={[0.22, 0.12, 0.02]}/><meshStandardMaterial color={color} roughness={0.95}/>
    </mesh>)}
    {/* Back to back, so the name reads the right way round from either side of the beam. */}
    {[0, Math.PI].map(turn => <mesh key={turn} position={[0, -0.06 - colors.length * 0.12 - 0.02, turn ? -0.013 : 0.013]} rotation-y={turn} raycast={noNpcRaycast}>
      <planeGeometry args={[0.3, 0.075]}/><meshBasicMaterial map={tag} toneMapped={false}/>
    </mesh>)}
  </group>;
}

/**
 * The pub's shared activities in the scene: the quiz board, darts in the board with their
 * scores, and fans' scarves on the beams. All of it hangs on the east wall or the ceiling,
 * so it hides with them in the cutaway overview.
 */
export default function PubActivities({ spec, state, players }: { spec: IndoorSpec; state?: PubState | null; players: readonly Player[] }) {
  const quiz = useMemo(() => liveCanvas(512, 384), []);
  const scores = useMemo(() => liveCanvas(256, 320), []);
  useEffect(() => () => { quiz.texture.dispose(); scores.texture.dispose(); }, [quiz, scores]);
  const label = (id: string) => spec.tables.find(table => table.id === id)?.label ?? id;
  const name = (id: string) => players.find(player => player.participantId === id)?.nickname ?? '팬';
  const nicknames = players.map(player => player.participantId + player.nickname).join();
  useEffect(() => {
    drawQuizBoard(quiz.canvas.getContext('2d')!, state, label); quiz.texture.needsUpdate = true;
    drawDartsBoard(scores.canvas.getContext('2d')!, state, name); scores.texture.needsUpdate = true;
    // Redraw when the state or the names change; the label helpers read the current props.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, nicknames, quiz, scores]);
  const room = spec.room;
  const lane = spec.furniture.find(item => item.id === 'darts-lane');
  const darts = state?.darts;
  return <group name="pub-activities" userData={{ scarves: state?.scarves.length ?? 0, darts: darts?.throws.length ?? 0 }}>
    <mesh name="pub-quiz-board" position={[room.maxX - 0.05, 1.7, -4.4]} rotation-y={-Math.PI / 2}>
      <planeGeometry args={[1.5, 1.125]}/><meshBasicMaterial map={quiz.texture} toneMapped={false}/>
    </mesh>
    {lane && <mesh name="pub-darts-scores" position={[room.maxX - 0.065, 1.6, lane.z + 1.15]} rotation-y={-Math.PI / 2}>
      <planeGeometry args={[0.56, 0.7]}/><meshBasicMaterial map={scores.texture} toneMapped={false}/>
    </mesh>}
    {/* Each dart lands across the board by how far the swing was from the centre. */}
    {lane && darts?.throws.map((entry, index) => {
      const first = entry.participantId === darts.players[0];
      return <group key={index} position={[room.maxX - 0.1, 1.73 + ((index % 3) - 1) * 0.045, lane.z + entry.offset * 0.2]}>
        <mesh rotation-z={Math.PI / 2} position-x={-0.07} raycast={noNpcRaycast}><cylinderGeometry args={[0.006, 0.004, 0.14, 6]}/><meshStandardMaterial color="#c9c9c9"/></mesh>
        <mesh position-x={-0.15} raycast={noNpcRaycast}><boxGeometry args={[0.04, 0.05, 0.005]}/><meshStandardMaterial color={first ? '#c0392b' : '#2d6cdf'}/></mesh>
      </group>;
    })}
    {state?.scarves.map(entry => {
      const slot = PUB_SCARF_SLOTS[entry.slot];
      if (!slot) return null;
      const club = getClub(entry.clubId);
      return <FanScarf key={entry.participantId} x={slot.x} y={spec.ceilingY - 0.24} z={slot.z - 0.01}
        colors={[club.color, club.accent, club.color, club.accent]} name={name(entry.participantId)}/>;
    })}
  </group>;
}

