import type { LoungeProps } from '../Lounge';
import ClubStadium from './ClubStadium';
import ManchesterDistrict from './ManchesterDistrict';
import type { StadiumTheme } from './geometry';

const theme: StadiumTheme = {
  modern: false, variant: 'old-trafford', primary: '#da2336', secondary: '#f2eee5', wall: '#737b81',
  club: 'MAN UTD', stand: 'STRETFORD END', entrance: 'OLD TRAFFORD',
};

export default function OldTrafford(props: LoungeProps) {
  return <><ClubStadium {...props} theme={theme}/><ManchesterDistrict/></>;
}
