import type { LoungeProps } from '../Lounge';
import ClubStadium from './ClubStadium';
import LondonDistrict from './LondonDistrict';
import type { StadiumTheme } from './geometry';

// Darker red banding keeps the bowl a single club colour instead of white stripes.
const theme: StadiumTheme = {
  modern: true, variant: 'emirates', primary: '#d2111b', secondary: '#a90d16', wall: '#d6dbde',
  club: 'ARSENAL', stand: 'NORTH BANK', entrance: 'VICTORIA CONCORDIA CRESCIT',
};

export default function Emirates(props: LoungeProps) {
  return <><ClubStadium {...props} theme={theme}/><LondonDistrict/></>;
}
