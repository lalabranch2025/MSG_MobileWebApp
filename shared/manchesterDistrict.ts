import { createCityDistrict } from './cityDistrict.js';

// Manchester's industrial canal district is a symbolic city scene, not a street survey.
export const MANCHESTER_DISTRICT = createCityDistrict([
  { id: 'united-store', x: -23, z: 36, width: 10, depth: 14, height: 8.4 },
  { id: 'record-shop', x: 24, z: 37, width: 10, depth: 16, height: 9 },
  { id: 'canal-cafe', x: -23, z: 55, width: 10, depth: 10, height: 6.8 },
  { id: 'warehouse-gallery', x: 24, z: 55, width: 10, depth: 10, height: 6.8 },
], { approach: '맨체스터 광장 연결로', square: '맨체스터 팬 광장', waterfront: '캐슬필드 운하 산책로',
  left: '창고 상점 거리', right: '레코드 골목' }, { enclosedApproach: true });
