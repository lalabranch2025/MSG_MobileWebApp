import type { LoungeProps } from '../Lounge';
import ClubStadium from './ClubStadium';
import ManchesterDistrict from './ManchesterDistrict';
import type { StadiumTheme } from './geometry';

const theme: StadiumTheme = {
  modern: false, variant: 'old-trafford', primary: '#da2336', secondary: '#f2eee5', wall: '#737b81',
  club: 'MAN UTD', stand: 'STRETFORD END', entrance: 'OLD TRAFFORD',
  // Grey cladding with a red band, matching the stands' grey backs and roofs.
  facade: {
    body: '#6c757a', pier: '#7c858a', plinth: '#8d9294', coping: '#c7cbcb', course: '#b3b9ba',
    accent: '#da2336', frame: '#2b3237', mullion: '#3b4348',
    doorGlass: '#dbb27a', innerGlass: '#c49f6f', windowGlass: '#b0946a', highGlass: '#9d8d73',
    roof: '#4a5257', plant: '#80898d', rooflight: '#93a5aa',
  },
};

export default function OldTrafford(props: LoungeProps) {
  return <><ClubStadium {...props} theme={theme}/><ManchesterDistrict/></>;
}
