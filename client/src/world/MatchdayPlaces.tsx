import { Html } from '@react-three/drei/web/Html.js'
import { FAN_TABLE, FAN_MEETING, MEMORY_SPOT } from '../../../shared/matchdayPlaces'
import type { Destination } from '../matchday/MatchdayHub'
import type { RefObject } from 'react'

export function MatchdayPlaces({ destination, labelLayer }: { destination?: Destination; labelLayer: RefObject<HTMLDivElement> }) {
  return <group>
    <group position={[FAN_TABLE.x, 0, FAN_TABLE.z]}>
      <mesh position-y={FAN_TABLE.height - 0.06}><boxGeometry args={[FAN_TABLE.width, 0.12, FAN_TABLE.depth]}/><meshStandardMaterial color="#ad8252"/></mesh>
      {[-1, 1].flatMap(x => [-1, 1].map(z => <mesh key={`${x}-${z}`} position={[x * 0.8, 0.39, z * 0.5]}><boxGeometry args={[0.12, 0.78, 0.12]}/><meshStandardMaterial color="#344d43"/></mesh>))}
    </group>
    {Array.from({ length: 6 }, (_, index) => {
      const angle = index * Math.PI / 3
      return <mesh key={index} position={[FAN_TABLE.x + Math.cos(angle) * 2, 0.035, FAN_TABLE.z + Math.sin(angle) * 1.65]} rotation-x={-Math.PI / 2}>
        <ringGeometry args={[0.25, 0.3, 20]}/><meshBasicMaterial color="#ebd39a" transparent opacity={0.7}/>
      </mesh>
    })}
    <mesh position={[MEMORY_SPOT.x, 0.04, MEMORY_SPOT.z]} rotation-x={-Math.PI / 2}><ringGeometry args={[2, 2.15, 40]}/><meshBasicMaterial color="#e4d1a0"/></mesh>
    <Html portal={labelLayer} center position={[FAN_TABLE.x, 1.2, FAN_TABLE.z]} zIndexRange={[2, 1]} style={{ pointerEvents: 'none' }}><span className="matchday-place-label">팬 테이블</span></Html>
    {destination && <group position={[destination.x, 0.06, destination.z]}>
      <mesh rotation-x={-Math.PI / 2}><ringGeometry args={[0.85, 1.05, 32]}/><meshBasicMaterial color="#a8f4ae" transparent opacity={0.85} depthWrite={false}/></mesh>
      <mesh position-y={1.5}><cylinderGeometry args={[0.05, 0.9, 3, 16, 1, true]}/><meshBasicMaterial color="#a8f4ae" transparent opacity={0.12} depthWrite={false}/></mesh>
      <Html portal={labelLayer} center position={[0, 3.4, 0]} zIndexRange={[3, 1]} style={{ pointerEvents: 'none' }}><span className="matchday-place-label">{destination.label} ↓</span></Html>
    </group>}
  </group>
}
