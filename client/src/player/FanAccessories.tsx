import { useFrame } from '@react-three/fiber'
import { useRef } from 'react'
import { BoxGeometry, Group, MeshStandardMaterial, SphereGeometry } from 'three'
import type { Player } from '../../../shared/protocol'

const box = new BoxGeometry(1, 1, 1)
const ball = new SphereGeometry(1, 8, 6)
const materials = Object.fromEntries(Object.entries({ red: '#c8323e', cream: '#fff4cf', dark: '#302e31', pole: '#b9b5a8', gold: '#e6bb54',
  glass: '#d8edf3', cola: '#4a2413', lemonade: '#f3eecb', tea: '#8a4b22' })
  .map(([key, color]) => [key, new MeshStandardMaterial({ color, roughness: 0.8 })]))

export function FanAccessories({ player }: { player: Player }) {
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
    {player.equipment === 'scarf' && <group ref={scarf} position={[0, 1.04, 0.15]}>
      <mesh geometry={box} material={materials.red} scale={[0.65, 0.13, 0.12]}/>
      {[-1, 1].map(side => <group key={side} position={[side * 0.24, -0.16, 0.04]}>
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
    {player.carry && <group name="pub-carry" position={[-0.37, 0.71, 0.21]}>
      {/* Pub drinks in a glass or cup and dishes in a basket; soft drinks only. */}
      {player.carry === 'fish-chips' || player.carry === 'pie' ? <>
        <mesh geometry={box} material={materials.dark} scale={[0.3, 0.06, 0.22]}/>
        <mesh geometry={box} material={materials.cream} position-y={0.04} scale={[0.27, 0.03, 0.19]}/>
        {player.carry === 'pie'
          ? <mesh geometry={ball} material={materials.gold} position-y={0.07} scale={[0.11, 0.05, 0.09]}/>
          : [-1, 0, 1].map(index => <mesh key={index} geometry={box} material={materials.gold} position={[index * 0.06, 0.08, -0.02]} rotation-y={index * 0.4} scale={[0.04, 0.04, 0.16]}/>)}
      </> : <>
        <mesh geometry={box} material={player.carry === 'tea' ? materials.cream : materials.glass} scale={player.carry === 'tea' ? [0.12, 0.12, 0.12] : [0.11, 0.24, 0.11]}/>
        <mesh geometry={box} material={player.carry === 'cola' ? materials.cola : player.carry === 'lemonade' ? materials.lemonade : materials.tea}
          position-y={player.carry === 'tea' ? 0.045 : -0.01} scale={player.carry === 'tea' ? [0.1, 0.03, 0.1] : [0.1, 0.2, 0.1]}/>
      </>}
    </group>}
    {player.snack && <group position={[-0.37, 0.71, 0.21]}>
      <mesh geometry={box} material={materials.red} scale={player.snack === 'drink' ? [0.15, 0.26, 0.15] : [0.24, 0.24, 0.19]}/>
      <mesh geometry={box} material={materials.cream} position-z={0.1} scale={[0.055, 0.22, 0.02]}/>
      {player.snack === 'drink' ? <mesh geometry={box} material={materials.cream} position-y={0.2} scale={[0.02, 0.2, 0.02]}/>
        : [-1, 0, 1].map(index => <mesh key={index} geometry={ball} material={materials.gold} position={[index * 0.07, 0.14, 0]} scale={0.07}/>)}
    </group>}
  </group>
}
