import { useRef, useState, type RefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import type { Player } from '../../../../shared/protocol';
import type { StadiumDefinition } from '../../../../shared/stadiums';
import { getStadiumAtmosphere, type AtmospherePhase, type AtmosphereQuality, type StaffRole } from '../../../../shared/stadiumAtmosphere';
import CityNpcs from './CityNpcs';
import Crowd from './Crowd';

export interface StadiumAtmosphereProps {
  stadium: StadiumDefinition;
  players: readonly Player[];
  selfId: string | null;
  video: HTMLVideoElement | null;
  phase: AtmospherePhase;
  quality: AtmosphereQuality;
  quiet: boolean;
  ritualAt?: number;
  serverNow?: () => number;
  onInteract?: (role: StaffRole) => void;
  labelLayer?: RefObject<HTMLDivElement>;
}

export default function StadiumAtmosphere(props: StadiumAtmosphereProps) {
  const config = getStadiumAtmosphere(props.stadium.id);
  const [automaticLow, setAutomaticLow] = useState(false);
  const sample = useRef({ seconds: 0, frames: 0, recovery: 0 });
  const low = props.quality === 'low' || automaticLow;
  useFrame((_, delta) => {
    if (!config || props.quiet || props.quality !== 'auto' || document.hidden || delta > 0.3 || !props.selfId) return;
    const state = sample.current;
    state.seconds += delta; state.frames++;
    if (automaticLow) state.recovery = delta < 0.022 ? state.recovery + delta : 0;
    if (state.seconds < 4) return;
    const frameMs = state.seconds * 1000 / state.frames;
    if (!automaticLow && frameMs > 34) { setAutomaticLow(true); state.recovery = 0; }
    else if (automaticLow && state.recovery >= 15) { setAutomaticLow(false); state.recovery = 0; }
    state.seconds = 0; state.frames = 0;
  });
  if (!config) return null;
  return <group name="stadium-atmosphere" userData={{ virtual: true, phase: props.phase, quality: low ? 'low' : 'base', quiet: props.quiet,
    staffCount: 4, walkerBudget: low ? 4 : 12, nearBudget: low ? 12 : 32, farBudget: low ? 256 : 512 }}>
    <CityNpcs config={config} players={props.players} selfId={props.selfId} phase={props.phase} low={low}
      quiet={props.quiet} onInteract={props.onInteract} labelLayer={props.labelLayer}/>
    <Crowd {...props} low={low}/>
  </group>;
}
