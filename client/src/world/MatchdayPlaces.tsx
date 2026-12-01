import { Html } from '@react-three/drei/web/Html.js'
import { MEMORY_SPOT } from '../../../shared/matchdayPlaces'
import type { Destination } from '../matchday/MatchdayHub'
import type { RefObject } from 'react'

export function MatchdayPlaces({ destination, labelLayer }: { destination?: Destination; labelLayer: RefObject<HTMLDivElement> }) {
  return <group name="matchday-place-markers">
    <mesh position={[MEMORY_SPOT.x, 0.04, MEMORY_SPOT.z]} rotation-x={-Math.PI / 2}><ringGeometry args={[2, 2.15, 40]}/><meshBasicMaterial color="#e4d1a0"/></mesh>
    {destination && <group position={[destination.x, 0.06, destination.z]}>
      <mesh rotation-x={-Math.PI / 2}><ringGeometry args={[0.85, 1.05, 32]}/><meshBasicMaterial color="#a8f4ae" transparent opacity={0.85} depthWrite={false}/></mesh>
      <mesh position-y={1.5}><cylinderGeometry args={[0.05, 0.9, 3, 16, 1, true]}/><meshBasicMaterial color="#a8f4ae" transparent opacity={0.12} depthWrite={false}/></mesh>
      <Html portal={labelLayer} center position={[0, 3.4, 0]} zIndexRange={[3, 1]} style={{ pointerEvents: 'none' }}><span className="matchday-place-label">{destination.label} ↓</span></Html>
    </group>}
  </group>
}
