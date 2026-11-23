import { cityDistrictLocation, createCityDistrict, insideCityDistrict } from './cityDistrict.js';
export { districtCanopy, type DistrictFootprint, type DistrictSolid, type CityDistrict as AnfieldDistrict } from './cityDistrict.js';

export const ANFIELD_DISTRICT = createCityDistrict([
  { id: 'club-store', x: -23, z: 36, width: 10, depth: 14, height: 8.4 },
  { id: 'music-hall', x: 24, z: 37, width: 10, depth: 16, height: 9 },
  { id: 'dock-cafe', x: -23, z: 55, width: 10, depth: 10, height: 6.8 },
  { id: 'gallery', x: 24, z: 55, width: 10, depth: 10, height: 6.8 },
], { approach: '리버풀 광장 연결로', square: '리버풀 팬 광장', waterfront: '머지강 수변 산책로',
  left: '도크 상점 거리', right: '음악 골목' }, { enclosedApproach: true });

export const insideAnfieldDistrict = (x: number, z: number) => insideCityDistrict(ANFIELD_DISTRICT, x, z);
export const anfieldDistrictLocation = (x: number, z: number) => cityDistrictLocation(ANFIELD_DISTRICT, x, z);
