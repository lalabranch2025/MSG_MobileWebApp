import type { LoungeProps } from '../Lounge';
import ClubStadium from './ClubStadium';
import LondonDistrict from './LondonDistrict';
import type { StadiumTheme } from './geometry';

// Darker red banding keeps the bowl a single club colour instead of white stripes.
const theme: StadiumTheme = {
  modern: true, variant: 'emirates', primary: '#d2111b', secondary: '#a90d16', wall: '#d6dbde',
  club: 'ARSENAL', stand: 'NORTH BANK', entrance: 'VICTORIA CONCORDIA CRESCIT',
  // Pale panels and cool glass under the white ring roof, with the club red band.
  facade: {
    body: '#cdd3d6', pier: '#e2e6e8', plinth: '#9aa3a8', coping: '#eef1f2', course: '#bcc4c8',
    accent: '#d2111b', frame: '#3b4650', mullion: '#56636c',
    doorGlass: '#e3c58e', innerGlass: '#b9cfd9', windowGlass: '#a9c3cf', highGlass: '#9db5c1',
    roof: '#8c979d', plant: '#a5afb4', rooflight: '#b8cbd3',
  },
};

export default function Emirates(props: LoungeProps) {
  return <><ClubStadium {...props} theme={theme}/><LondonDistrict/></>;
}
