import { useFrame } from '@react-three/fiber';
import { lazy, Suspense, useRef } from 'react';
import type { MatchDefinition } from '../../../shared/match';
import type { Seat } from '../../../shared/seats';
import type { StadiumDefinition } from '../../../shared/stadiums';
import type { Player } from '../../../shared/protocol';
import type { TableOrder } from '../../../shared/venueOrders';
import type { PubState } from '../../../shared/pubGames';

const LegacyLounge = lazy(() => import('./LegacyLounge'));
const Anfield = lazy(() => import('./stadiums/Anfield'));
const Tottenham = lazy(() => import('./stadiums/Tottenham'));
const OldTrafford = lazy(() => import('./stadiums/OldTrafford'));
const Emirates = lazy(() => import('./stadiums/Emirates'));
const ChickenShop = lazy(() => import('./venues/ChickenShop'));
const Pub = lazy(() => import('./venues/Pub'));

export interface LoungeProps {
  video: HTMLVideoElement | null;
  inRoom: boolean;
  onSit?: (id: string) => void;
  previewSeat?: Seat;
  stadium: StadiumDefinition;
  match: MatchDefinition;
  onReady?: () => void;
  /** Room players, for scenery that makes way for real fans (venue customers). */
  players?: readonly Player[];
  /** Venue table orders and the room clock, for food on tables and departing scooters. */
  tableOrders?: readonly TableOrder[];
  serverNow?: () => number;
  /** The pub's quiz, darts, rounds and scarves. */
  pubState?: PubState | null;
  /** When the room's match started (server time), for screens that keep their own video in step. */
  roomStartedAt?: number;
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
    : props.stadium.id === 'tottenham' ? Tottenham
    : props.stadium.id === 'old-trafford' ? OldTrafford
    : props.stadium.id === 'emirates' ? Emirates
    : props.stadium.id === 'chicken-shop' ? ChickenShop
    : props.stadium.id === 'corner-flag' ? Pub : LegacyLounge;
  return <Suspense fallback={null}><Scene {...props}/><Ready key={props.stadium.id} onReady={props.onReady}/></Suspense>;
}
