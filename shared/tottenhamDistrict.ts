import { createCityDistrict } from './cityDistrict.js';

// A symbolic north London high street beside the Lee Valley: a composite scene for the
// Tottenham fan square, not a survey of the stadium's surroundings.
export const TOTTENHAM_DISTRICT = createCityDistrict([
  { id: 'spurs-store', x: -23, z: 36, width: 10, depth: 14, height: 9 },
  { id: 'market-hall', x: 24, z: 37, width: 10, depth: 16, height: 9.6 },
  { id: 'bakery', x: -23, z: 55, width: 10, depth: 10, height: 8.4 },
  { id: 'arts-hall', x: 24, z: 55, width: 10, depth: 10, height: 8.8 },
], { approach: '토트넘 광장 연결로', square: '하이 로드 팬 광장', waterfront: '리 밸리 수변 산책로',
  left: '하이 로드 상점가', right: '그린 마켓 골목' }, { enclosedApproach: true });
