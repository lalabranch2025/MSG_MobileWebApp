import { createCityDistrict } from './cityDistrict.js';

// A symbolic London scene: Islington's Georgian shop streets in front of a Thames skyline.
// It is a composite for the Emirates fan square, not a survey of the stadium's surroundings.
export const LONDON_DISTRICT = createCityDistrict([
  { id: 'arsenal-store', x: -23, z: 36, width: 10, depth: 14, height: 9.2 },
  { id: 'vintage-passage', x: 24, z: 37, width: 10, depth: 16, height: 9.6 },
  { id: 'tea-room', x: -23, z: 55, width: 10, depth: 10, height: 7.4 },
  { id: 'theatre', x: 24, z: 55, width: 10, depth: 10, height: 8.2 },
], { approach: '런던 광장 연결로', square: '이슬링턴 팬 광장', waterfront: '템스강 수변 산책로',
  left: '어퍼 스트리트 상점가', right: '빈티지 패시지' }, { enclosedApproach: true });
