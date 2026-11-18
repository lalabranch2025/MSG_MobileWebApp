import type { LoungeProps } from '../Lounge';
import ClubStadium from './ClubStadium';

const theme = {
  modern: true, primary: '#263b59', secondary: '#ecf1f3', wall: '#d4dbdf',
  club: 'TOTTENHAM HOTSPUR', stand: 'SOUTH STAND', entrance: 'TO DARE IS TO DO',
};

export default function Tottenham(props: LoungeProps) {
  return <ClubStadium {...props} theme={theme}/>;
}
