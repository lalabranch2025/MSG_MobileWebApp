import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import { BoxGeometry, Group, MeshStandardMaterial, SphereGeometry } from 'three'
import type { Player } from '../../../shared/protocol'
import { isCheerTool, type CheerTool, type FanKit } from '../../../shared/matchday'
import { CHEER_MOTION, CHEER_TOOL_SCALE, CODE_TOOL_COLOURS, HELD_GRIP, RAISED_GRIP, cheerToolMaterial, useCheerToolModel } from './cheerTools'

const box = new BoxGeometry(1, 1, 1)
const ball = new SphereGeometry(1, 8, 6)
// Shared materials per colour; `red`/`cream` are the kit's main and trim colours.
const cache = new Map<string, MeshStandardMaterial>()
const material = (color: string) => {
  if (!cache.has(color)) cache.set(color, new MeshStandardMaterial({ color, roughness: 0.8 }))
  return cache.get(color)!
}
const RED_KIT = { prop: '#c8323e', trim: '#fff4cf' }

/** A borrowed matchday scarf, with long ends the bear can grip beside its ears. */
export function HeldScarf({ kit = RED_KIT }: { kit?: Pick<FanKit, 'prop' | 'trim'> }) {
  const wool = material(kit.prop), stripe = material(kit.trim)
  return <group dispose={null}>
    <mesh geometry={box} material={wool} scale={[1.14, 0.13, 0.045]}/>
    {[-1, 1].map(side => <group key={side} position-x={side * 0.49}>
      <mesh geometry={box} material={wool} position-y={-0.19} scale={[0.14, 0.38, 0.046]}/>
      <mesh geometry={box} material={stripe} position-y={-0.31} scale={[0.141, 0.055, 0.048]}/>
      <mesh geometry={box} material={stripe} position-x={-side * 0.16} scale={[0.065, 0.132, 0.047]}/>
    </group>)}
  </group>
}

/**
 * A cheering tool in the right paw: hung beside the hip, raised above the head and shaken
 * while cheering. The code stand-in (a stick in the tool's colours) shows until the model is in.
 */
function HeldCheerTool({ tool, cheering }: { tool: CheerTool; cheering: boolean }) {
  const geometry = useCheerToolModel(tool)
  const grip = useRef<Group>(null)
  const canvas = useThree(state => state.gl.domElement)
  useEffect(() => { canvas.dataset.cheerTool = geometry ? 'blender' : 'code' }, [canvas, geometry])
  const motion = CHEER_MOTION[tool]
  useFrame(({ clock }) => {
    const held = grip.current
    if (!held) return
    const beat = clock.elapsedTime * motion.speed
    const at = cheering ? RAISED_GRIP : HELD_GRIP
    held.position.set(at.x, at.y + (cheering ? Math.abs(Math.sin(beat)) * motion.hop : 0), at.z)
    held.rotation.z = at.lean + (cheering ? Math.sin(beat) * motion.swing : 0)
  })
  const [head, handle] = CODE_TOOL_COLOURS[tool]
  return <group ref={grip} name="cheer-tool" userData={{ tool, model: geometry ? 'blender' : 'code' }}
    position={[HELD_GRIP.x, HELD_GRIP.y, HELD_GRIP.z]} rotation-z={HELD_GRIP.lean}>
    {geometry ? <mesh geometry={geometry} material={cheerToolMaterial} scale={CHEER_TOOL_SCALE}/> : <>
      <mesh geometry={box} material={material(handle)} position-y={0.2} scale={[0.035, 0.4, 0.035]}/>
      {tool === 'taegeukgi'
        ? <mesh geometry={box} material={material(head)} position={[0.17, 0.33, 0]} scale={[0.33, 0.22, 0.02]}/>
        : <mesh geometry={ball} material={material(head)} position-y={0.36} scale={[0.1, 0.12, 0.06]}/>}
    </>}
  </group>
}

export function FanAccessories({ player, kit = RED_KIT }: {
  player: Pick<Player, 'equipment' | 'emote' | 'snack' | 'carry'>; kit?: Pick<FanKit, 'prop' | 'trim'>
}) {
  const materials = { red: material(kit.prop), cream: material(kit.trim), dark: material('#302e31'),
    pole: material('#b9b5a8'), gold: material('#e6bb54'),
    // Pub items keep their own colours whatever the kit: paper, a glass and three soft drinks.
    kraft: material('#c99a5b'), eats: material('#0aa5ef'),
    paper: material('#fff4cf'), glass: material('#d8edf3'), cola: material('#4a2413'), lemonade: material('#f3eecb'), tea: material('#8a4b22') }
  const scarf = useRef<Group>(null)
  const flag = useRef<Group>(null)
  useFrame(({ clock }) => {
    if (scarf.current) {
      scarf.current.position.y = player.emote === 'cheer' ? 1.82 : 1.04
      scarf.current.scale.x = player.emote === 'cheer' ? 1.9 : 1
      scarf.current.rotation.z = player.emote === 'cheer' ? Math.sin(clock.elapsedTime * 3) * 0.06 : 0
    }
    if (flag.current) flag.current.rotation.z = player.emote === 'cheer' ? Math.sin(clock.elapsedTime * 4) * 0.15 : -0.1
  })
  return <group dispose={null}>
    {/* Worn on the chest of the Blender bear (front at z 0.24 here); the code bear sits just behind it. */}
    {player.equipment === 'scarf' && <group ref={scarf} position={[0, 1.04, 0.25]}>
      <mesh geometry={box} material={materials.red} scale={[0.65, 0.13, 0.12]}/>
      {[-1, 1].map(side => <group key={side} position={[side * 0.24, -0.16, 0]}>
        <mesh geometry={box} material={materials.red} scale={[0.13, 0.38, 0.07]}/>
        <mesh geometry={box} material={materials.cream} position-y={-0.12} scale={[0.14, 0.06, 0.08]}/>
      </group>)}
    </group>}
    {player.equipment?.startsWith('flag-') && <group ref={flag} position={[0.43, 0.8, 0.08]}>
      <mesh geometry={box} material={materials.pole} position-y={0.6} scale={[0.035, 1.4, 0.035]}/>
      <mesh geometry={box} material={materials.red} position={[0.38, 1.04, 0]} scale={[0.72, 0.46, 0.025]}/>
      {player.equipment === 'flag-stripes' && <mesh geometry={box} material={materials.cream} position={[0.38, 1.04, 0.018]} scale={[0.72, 0.12, 0.026]}/>}
      {player.equipment === 'flag-diagonal' && <mesh geometry={box} material={materials.cream} position={[0.38, 1.04, 0.018]} rotation-z={0.4} scale={[0.66, 0.08, 0.026]}/>}
      {player.equipment === 'flag-checks' && [0, 1, 2, 3].map(index => <mesh key={index} geometry={box} material={materials.cream} position={[0.11 + (index % 2) * 0.36, 0.925 + Math.floor(index / 2) * 0.23, 0.018]} scale={[0.18, 0.23, 0.026]}/>)}
    </group>}
    {isCheerTool(player.equipment) && <HeldCheerTool tool={player.equipment} cheering={player.emote === 'cheer'}/>}
    {player.carry && <group name="pub-carry" position={[-0.37, 0.71, 0.21]}>
      {/* Pub drinks in a glass or cup and dishes in a basket; soft drinks only. */}
      {player.carry === 'fish-chips' || player.carry === 'pie' ? <>
        <mesh geometry={box} material={materials.dark} scale={[0.3, 0.06, 0.22]}/>
        <mesh geometry={box} material={materials.paper} position-y={0.04} scale={[0.27, 0.03, 0.19]}/>
        {player.carry === 'pie'
          ? <mesh geometry={ball} material={materials.gold} position-y={0.07} scale={[0.11, 0.05, 0.09]}/>
          : [-1, 0, 1].map(index => <mesh key={index} geometry={box} material={materials.gold} position={[index * 0.06, 0.08, -0.02]} rotation-y={index * 0.4} scale={[0.04, 0.04, 0.16]}/>)}
      </> : <>
        <mesh geometry={box} material={player.carry === 'tea' ? materials.paper : materials.glass} scale={player.carry === 'tea' ? [0.12, 0.12, 0.12] : [0.11, 0.24, 0.11]}/>
        <mesh geometry={box} material={player.carry === 'cola' ? materials.cola : player.carry === 'lemonade' ? materials.lemonade : materials.tea}
          position-y={player.carry === 'tea' ? 0.045 : -0.01} scale={player.carry === 'tea' ? [0.1, 0.03, 0.1] : [0.1, 0.2, 0.1]}/>
      </>}
    </group>}
    {/* A kraft box from the square's food truck, with the Eats-blue band and a drumstick on top. */}
    {player.snack === 'chicken' && <group name="truck-chicken" position={[-0.37, 0.71, 0.21]}>
      <mesh geometry={box} material={materials.kraft} scale={[0.3, 0.17, 0.24]}/>
      <mesh geometry={box} material={materials.eats} position-y={-0.02} scale={[0.305, 0.05, 0.245]}/>
      <mesh geometry={ball} material={materials.gold} position={[-0.03, 0.12, 0]} scale={[0.09, 0.06, 0.07]}/>
      <mesh geometry={box} material={materials.paper} position={[0.08, 0.12, 0]} scale={[0.09, 0.025, 0.025]}/>
    </group>}
    {player.snack && player.snack !== 'chicken' && <group position={[-0.37, 0.71, 0.21]}>
      <mesh geometry={box} material={materials.red} scale={player.snack === 'drink' ? [0.15, 0.26, 0.15] : [0.24, 0.24, 0.19]}/>
      <mesh geometry={box} material={materials.cream} position-z={0.1} scale={[0.055, 0.22, 0.02]}/>
      {player.snack === 'drink' ? <mesh geometry={box} material={materials.cream} position-y={0.2} scale={[0.02, 0.2, 0.02]}/>
        : [-1, 0, 1].map(index => <mesh key={index} geometry={ball} material={materials.gold} position={[index * 0.07, 0.14, 0]} scale={0.07}/>)}
    </group>}
  </group>
}
