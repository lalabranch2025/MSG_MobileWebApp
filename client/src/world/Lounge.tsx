import { useFrame } from '@react-three/fiber';
import { lazy, Suspense, useRef } from 'react';
import type { MatchDefinition } from '../../../shared/match';
import type { Seat } from '../../../shared/seats';
import type { StadiumDefinition } from '../../../shared/stadiums';

const LegacyLounge = lazy(() => import('./LegacyLounge'));
const Anfield = lazy(() => import('./stadiums/Anfield'));
const Tottenham = lazy(() => import('./stadiums/Tottenham'));

export interface LoungeProps {
  video: HTMLVideoElement | null;
  inRoom: boolean;
  onSit?: (id: string) => void;
  previewSeat?: Seat;
  stadium: StadiumDefinition;
  match: MatchDefinition;
  onReady?: () => void;
}

function Ready({ onReady }: { onReady?: () => void }) {
  const ready = useRef(false);
  useFrame(() => {
    if (!ready.current) { ready.current = true; onReady?.(); }
  });
  return null;
}

export default function Lounge(props: LoungeProps) {
  const Scene = props.stadium.id === 'anfield' ? Anfield
    : props.stadium.id === 'tottenham' ? Tottenham : LegacyLounge;
  return <Suspense fallback={null}><Scene {...props}/><Ready key={props.stadium.id} onReady={props.onReady}/></Suspense>;
}
