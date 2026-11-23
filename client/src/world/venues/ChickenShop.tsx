import { useCallback, useMemo } from 'react';
import type { LoungeProps } from '../Lounge';
import SeatInstances from '../SeatInstances';
import VenueShell, { type VenueColors } from './VenueShell';
import WallScreens, { type ScreenPlacement } from './WallScreen';
import { CHICKEN_SHOP } from '../../../../shared/chickenShop';
import { TABLE_HEIGHT, tableWidth } from '../../../../shared/venues';

// Grey-box stage: neutral surfaces so layout, seating and camera can be judged before the art pass.
const colors: VenueColors = { floor: '#9a9790', wall: '#c9c6bf', ceiling: '#b9b6ae', trim: '#6f6c66', light: '#f4efe2' };

export default function ChickenShop({ stadium, match, video, inRoom, onSit, previewSeat }: LoungeProps) {
  const { layout } = stadium;
  const spec = layout.indoor ?? CHICKEN_SHOP;
  const screens = useMemo<ScreenPlacement[]>(() => [
    { x: layout.board.x, y: layout.board.centerY, z: layout.board.z + 0.02, yaw: 0,
      width: layout.board.width, height: layout.board.height },
    ...spec.sideScreens.map(screen => ({ ...screen })),
  ], [layout.board, spec.sideScreens]);
  const seatColor = useCallback(() => '#7f8a93', []);
  return <group name={stadium.id} userData={{ stadiumId: stadium.id, venue: true }}>
    {/* Structural meshes stop clicks so a wall never seats someone in a chair behind it. */}
    <group onClick={onSit ? event => event.stopPropagation() : undefined}>
      <VenueShell spec={spec} colors={colors}/>
      {spec.tables.map(table => {
        const width = tableWidth(table);
        return <group key={table.id} name={`venue-table-${table.id}`} position={[table.x, 0, table.z]}>
          <mesh position-y={TABLE_HEIGHT - 0.03}><boxGeometry args={[width, 0.06, 0.8]}/><meshStandardMaterial color="#b4b8bb" roughness={0.5} metalness={0.3}/></mesh>
          <mesh position-y={(TABLE_HEIGHT - 0.06) / 2}><boxGeometry args={[0.12, TABLE_HEIGHT - 0.06, 0.12]}/><meshStandardMaterial color="#5c6166"/></mesh>
          <mesh position-y={0.02}><boxGeometry args={[0.6, 0.04, 0.5]}/><meshStandardMaterial color="#5c6166"/></mesh>
        </group>;
      })}
      {spec.furniture.map(item => <mesh key={item.id} name={`venue-${item.id}`} position={[item.x, item.height / 2, item.z]}>
        <boxGeometry args={[item.width, item.height, item.depth]}/><meshStandardMaterial color="#8a8f94" roughness={0.8}/>
      </mesh>)}
    </group>
    <SeatInstances seats={layout.seats} colorAt={seatColor} onSit={onSit} name="venue-seats"/>
    <WallScreens screens={screens} video={video} inRoom={inRoom} title={stadium.name} subtitle={`${match.homeKo} vs ${match.awayKo}`}/>
    {previewSeat && <mesh raycast={() => {}} position={[previewSeat.x, previewSeat.y + 0.018, previewSeat.z]} rotation-x={-Math.PI / 2} rotation-z={-previewSeat.yaw}>
      <ringGeometry args={[0.33, 0.39, 4, 1, Math.PI / 4]}/><meshBasicMaterial color="#b3f6fa" toneMapped={false}/>
    </mesh>}
  </group>;
}
