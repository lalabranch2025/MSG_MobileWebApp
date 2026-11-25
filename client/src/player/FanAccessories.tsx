import { useFrame } from '@react-three/fiber'
import { useRef } from 'react'
import { BoxGeometry, Group, MeshStandardMaterial, SphereGeometry } from 'three'
import type { Player } from '../../../shared/protocol'
import type { FanKit } from '../../../shared/matchday'

const box = new BoxGeometry(1, 1, 1)
const ball = new SphereGeometry(1, 8, 6)
// Shared materials per colour; `red`/`cream` are the kit's main and trim colours.
const cache = new Map<string, MeshStandardMaterial>()
const material = (color: string) => {
  if (!cache.has(color)) cache.set(color, new MeshStandardMaterial({ color, roughness: 0.8 }))
  return cache.get(color)!
}
const RED_KIT = { prop: '#c8323e', trim: '#fff4cf' }

export function FanAccessories({ player, kit = RED_KIT }: { player: Player; kit?: Pick<FanKit, 'prop' | 'trim'> }) {
  const materials = { red: material(kit.prop), cream: material(kit.trim), dark: material('#302e31'),
    pole: material('#b9b5a8'), gold: material('#e6bb54') }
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
    {player.snack && <group position={[-0.37, 0.71, 0.21]}>
      <mesh geometry={box} material={materials.red} scale={player.snack === 'drink' ? [0.15, 0.26, 0.15] : [0.24, 0.24, 0.19]}/>
      <mesh geometry={box} material={materials.cream} position-z={0.1} scale={[0.055, 0.22, 0.02]}/>
      {player.snack === 'drink' ? <mesh geometry={box} material={materials.cream} position-y={0.2} scale={[0.02, 0.2, 0.02]}/>
        : [-1, 0, 1].map(index => <mesh key={index} geometry={ball} material={materials.gold} position={[index * 0.07, 0.14, 0]} scale={0.07}/>)}
    </group>}
  </group>
}
