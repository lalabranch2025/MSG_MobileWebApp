import { useEffect, useRef, useState, type RefObject } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import type { Player } from '../../../../shared/protocol';
import type { StadiumDefinition } from '../../../../shared/stadiums';
import { ATMOSPHERE_BUDGETS, getStadiumAtmosphere, type AtmospherePhase, type AtmosphereQuality, type StaffRole } from '../../../../shared/stadiumAtmosphere';
import CityNpcs from './CityNpcs';
import Crowd from './Crowd';
import { usePeopleFile } from './peopleModel';
import StadiumCrew from './StadiumCrew';
import type { Destination } from '../../matchday/MatchdayHub';

export interface StadiumAtmosphereProps {
  stadium: StadiumDefinition;
  players: readonly Player[];
  selfId: string | null;
  video: HTMLVideoElement | null;
  phase: AtmospherePhase;
  quality: AtmosphereQuality;
  quiet: boolean;
  ritualAt?: number;
  /** Server time a halftime 박 opened: the crowd and crew applaud (matchReaction.ts). */
  applauseAt?: number;
  serverNow?: () => number;
  onInteract?: (role: StaffRole) => void;
  destination?: Destination;
  photographerPosing?: boolean;
  labelLayer?: RefObject<HTMLDivElement>;
}

export default function StadiumAtmosphere(props: StadiumAtmosphereProps) {
  const config = getStadiumAtmosphere(props.stadium.id);
  // Pitch-side crew only needs the shared field and stands, so Tottenham has them even without a crowd.
  const crew = !!props.stadium.layout.field && !!props.stadium.layout.terraces?.length;
  const [automaticLow, setAutomaticLow] = useState(false);
  const sample = useRef({ seconds: 0, frames: 0, recovery: 0 });
  const low = props.quality === 'low' || automaticLow;
  // Crowd and crew share one people file; the canvas says which models are on screen.
  const people = usePeopleFile();
  const canvas = useThree(state => state.gl.domElement);
  useEffect(() => { canvas.dataset.peopleModel = people ? 'blender' : 'code'; }, [canvas, people]);
  useFrame((_, delta) => {
    if ((!config && !crew) || props.quiet || props.quality !== 'auto' || document.hidden || delta > 0.3 || !props.selfId) return;
    const state = sample.current;
    state.seconds += delta; state.frames++;
    if (automaticLow) state.recovery = delta < 0.022 ? state.recovery + delta : 0;
    if (state.seconds < 4) return;
    const frameMs = state.seconds * 1000 / state.frames;
    if (!automaticLow && frameMs > 34) { setAutomaticLow(true); state.recovery = 0; }
    else if (automaticLow && state.recovery >= 15) { setAutomaticLow(false); state.recovery = 0; }
    state.seconds = 0; state.frames = 0;
  });
  if (!config && !crew) return null;
  const budget = ATMOSPHERE_BUDGETS[low ? 'low' : 'base'];
  return <group name="stadium-atmosphere" userData={{ virtual: true, phase: props.phase, quality: low ? 'low' : 'base', quiet: props.quiet,
    staffCount: config ? budget.staff : 0, walkerBudget: config ? budget.walkers : 0, nearBudget: config ? budget.near : 0 }}>
    {config && <CityNpcs config={config} stadium={props.stadium} people={people} players={props.players} selfId={props.selfId} phase={props.phase} low={low}
      quiet={props.quiet} onInteract={props.onInteract} labelLayer={props.labelLayer} serverNow={props.serverNow} destination={props.destination} photographerPosing={props.photographerPosing}/>}
    {config && <Crowd {...props} low={low}/>}
    {crew && <StadiumCrew stadium={props.stadium} players={props.players} selfId={props.selfId} video={props.video}
      phase={props.phase} low={low} quiet={props.quiet} ritualAt={props.ritualAt} serverNow={props.serverNow} applauseAt={props.applauseAt}
      labelLayer={props.labelLayer}/>}
  </group>;
}
