import type { LoungeProps } from '../Lounge';
import ClubStadium from './ClubStadium';
import TottenhamDistrict from './TottenhamDistrict';
import type { StadiumTheme } from './geometry';

const theme: StadiumTheme = {
  modern: true, primary: '#263b59', secondary: '#ecf1f3', wall: '#d4dbdf',
  club: 'TOTTENHAM HOTSPUR', stand: 'SOUTH STAND', entrance: 'TO DARE IS TO DO',
  // White panels with a navy band, like the stadium's own cladding.
  facade: {
    body: '#d2d9dd', pier: '#e6ebee', plinth: '#98a3ab', coping: '#f1f4f5', course: '#bfc9cf',
    accent: '#263b59', frame: '#22303f', mullion: '#4b5b69',
    doorGlass: '#e4ca97', innerGlass: '#d8c08f', windowGlass: '#b2c8d3', highGlass: '#a5bcc8',
    roof: '#8a96a0', plant: '#a7b2b9', rooflight: '#bccdd5',
  },
};

export default function Tottenham(props: LoungeProps) {
  return <><ClubStadium {...props} theme={theme}/><TottenhamDistrict/></>;
}
