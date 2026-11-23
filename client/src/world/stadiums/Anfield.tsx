import type { LoungeProps } from '../Lounge';
import ClubStadium from './ClubStadium';
import AnfieldDistrict from './AnfieldDistrict';

const theme = {
  modern: false, primary: '#bd263a', secondary: '#f2d8c4', wall: '#70463f',
  club: 'LIVERPOOL FC', stand: 'THE KOP', entrance: 'THIS IS ANFIELD',
};

export default function Anfield(props: LoungeProps) {
  return <><ClubStadium {...props} theme={theme}/><AnfieldDistrict layout={props.stadium.layout}/></>;
}
