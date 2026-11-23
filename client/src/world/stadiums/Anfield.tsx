import type { LoungeProps } from '../Lounge';
import ClubStadium from './ClubStadium';
import AnfieldDistrict from './AnfieldDistrict';
import type { StadiumTheme } from './geometry';

const theme: StadiumTheme = {
  modern: false, primary: '#bd263a', secondary: '#f2d8c4', wall: '#70463f',
  club: 'LIVERPOOL FC', stand: 'THE KOP', entrance: 'THIS IS ANFIELD',
  // Red brick with stone trims, like the dock houses on the square.
  facade: {
    body: '#7b4a40', pier: '#8b5749', plinth: '#9a9285', coping: '#cfc2a3', course: '#d2c4a2',
    accent: '#bc2639', frame: '#263b46', mullion: '#344a58',
    doorGlass: '#d7ad76', innerGlass: '#c39a66', windowGlass: '#a9875d', highGlass: '#9d8a68',
    roof: '#4b5359', plant: '#79878b', rooflight: '#8fa3a8',
  },
};

export default function Anfield(props: LoungeProps) {
  return <><ClubStadium {...props} theme={theme}/><AnfieldDistrict/></>;
}
