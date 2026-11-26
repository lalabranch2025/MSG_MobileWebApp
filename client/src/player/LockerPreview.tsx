import { Canvas, useFrame } from '@react-three/fiber'
import { useRef, useState, type MutableRefObject, type PointerEvent as ReactPointerEvent } from 'react'
import { MathUtils, NeutralToneMapping, type Group } from 'three'
import { fanPropsFor, type Equipment } from '../../../shared/matchday'
import { teamKit } from '../../../shared/teamKits'
import type { Fur, Hat } from '../../../shared/avatarLook'
import { Icon } from '../ClubGraphics'
import { avatarGeometry, avatarMaterial, codeHat } from './avatarGeometry'
import { bearHat, bearParts, useBearFile } from './bearModel'
import { FanAccessories } from './FanAccessories'

export interface LockerLook { team: string | null; equipment: Equipment | null; fur: Fur; hat: Hat }

/**
 * One bear on a turntable, built from the same parts and joint offsets as the in-game
 * avatar (Avatar.tsx), so the locker shows exactly what the room will see.
 */
function PreviewBear({ look, jersey, stadiumId, cheer, turn }: {
  look: LockerLook; jersey: string; stadiumId: string; cheer: boolean
  turn: MutableRefObject<{ yaw: number; heldAt: number }>
}) {
  const file = useBearFile()
  const kit = teamKit(look.team, jersey)
  const parts = file ? bearParts(file, kit, look.fur) : avatarGeometry(kit.shirt, look.fur)
  const colours = fanPropsFor(look.team, stadiumId)
  const spin = useRef<Group>(null!)
  const arms = useRef<Group[]>([])
  useFrame(({ clock }, dt) => {
    const state = turn.current
    // Idle turntable; a drag or a turn button takes over for a moment.
    if (clock.elapsedTime - state.heldAt > 2.5) state.yaw += dt * 0.45
    spin.current.rotation.y = MathUtils.damp(spin.current.rotation.y, state.yaw, 10, dt)
    arms.current.forEach((arm, index) => {
      const side = index === 0 ? -1 : 1
      arm.rotation.z = MathUtils.damp(arm.rotation.z, side * (cheer ? 2.5 : 0.19), 12, dt)
    })
  })
  return <group ref={spin} name="locker-bear" userData={{ kit: kit.clubId || 'neutral', equipment: look.equipment ?? 'none', fur: look.fur, hat: look.hat }}>
    <mesh geometry={parts.body} material={avatarMaterial}/>
    {look.hat !== 'none' && <mesh geometry={file ? bearHat(file, look.hat, colours) : codeHat(look.hat, colours)} material={avatarMaterial}/>}
    <FanAccessories player={{ equipment: look.equipment, emote: cheer ? 'cheer' : null, snack: null, carry: null }} kit={colours}/>
    {([-1, 1] as const).map((side, index) => <group key={side}>
      <group ref={arm => { if (arm) arms.current[index] = arm }} position={[side * 0.302, 0.99, 0]} rotation-z={side * 0.19}>
        <mesh geometry={parts.arm} material={avatarMaterial}/>
      </group>
      <group position={[side * 0.145, 0.47, 0]}>
        <mesh geometry={parts.thigh} material={avatarMaterial}/>
        <group position={[0, -0.205, 0]}><mesh geometry={parts.calf} material={avatarMaterial}/></group>
      </group>
    </group>)}
  </group>
}

export function LockerPreview({ look, jersey, stadiumId }: { look: LockerLook; jersey: string; stadiumId: string }) {
  const turn = useRef({ yaw: 0.35, heldAt: -Infinity })
  const drag = useRef<{ id: number; x: number } | null>(null)
  const clock = useRef(0)
  const [cheer, setCheer] = useState(false)
  const hold = () => { turn.current.heldAt = clock.current }
  function down(event: ReactPointerEvent<HTMLDivElement>) {
    if (drag.current || (event.pointerType === 'mouse' && event.button !== 0)) return
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = { id: event.pointerId, x: event.clientX }
  }
  function move(event: ReactPointerEvent<HTMLDivElement>) {
    if (drag.current?.id !== event.pointerId) return
    turn.current.yaw += (event.clientX - drag.current.x) * 0.012
    drag.current.x = event.clientX
    hold()
  }
  function up(event: ReactPointerEvent<HTMLDivElement>) { if (drag.current?.id === event.pointerId) drag.current = null }
  return <div className="locker-preview">
    <div className="locker-stage" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
      role="img" aria-label="내 곰 미리보기. 끌어서 돌려 볼 수 있어요.">
      <Canvas dpr={[1, 1.5]} camera={{ position: [0, 1.15, 3.95], fov: 34, near: 0.1, far: 20 }}
        gl={{ antialias: true, alpha: true, toneMapping: NeutralToneMapping }} onCreated={({ camera }) => camera.lookAt(0, 1.05, 0)}>
        <hemisphereLight args={['#dfe9ff', '#5d6c82', 1.5]}/>
        <directionalLight position={[2.5, 4, 3]} intensity={1.6}/>
        <directionalLight position={[-3, 2, -2]} intensity={0.6} color="#9fc3ff"/>
        <ClockTap clock={clock}/>
        <group position-y={0.13}>
          <PreviewBear look={look} jersey={jersey} stadiumId={stadiumId} cheer={cheer} turn={turn}/>
        </group>
        <mesh rotation-x={-Math.PI / 2} position-y={0.12}>
          <circleGeometry args={[0.78, 40]}/>
          <meshStandardMaterial color="#22324a" roughness={0.9}/>
        </mesh>
      </Canvas>
    </div>
    <div className="locker-preview-tools">
      <button type="button" className="icon-button" aria-label="왼쪽으로 돌리기" onClick={() => { turn.current.yaw -= Math.PI / 4; hold() }}><Icon name="rotateLeft" size={17}/></button>
      <button type="button" className="locker-cheer" aria-pressed={cheer} onClick={() => setCheer(!cheer)}><Icon name="cheer" size={16}/> 응원 동작</button>
      <button type="button" className="icon-button" aria-label="오른쪽으로 돌리기" onClick={() => { turn.current.yaw += Math.PI / 4; hold() }}><Icon name="rotateRight" size={17}/></button>
    </div>
  </div>
}

/** Keeps the canvas clock where the DOM turn buttons can read it. */
function ClockTap({ clock }: { clock: MutableRefObject<number> }) {
  useFrame(state => { clock.current = state.clock.elapsedTime })
  return null
}
