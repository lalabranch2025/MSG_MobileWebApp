import { describe, expect, it } from 'vitest';
import { getStadium } from '../../../../shared/stadiums';
import { getStadiumAtmosphere } from '../../../../shared/stadiumAtmosphere';
import { getDecorativeCrowdPoints } from '../stadiums/decorativeStands';
import { crowdDensity, crowdSection, crowdTeams, dressFan, SECTION_DENSITY, SLOT, type CrowdSection } from './crowdOutfits';
import { populateCrowd, type CrowdSlot } from './npcVisibility';

function crowdOf(id: string) {
  const stadium = getStadium(id), seed = getStadiumAtmosphere(id)!.seed;
  const seats: CrowdSlot[] = stadium.layout.seats.filter(seat => seat.terraceId)
    .map(seat => ({ id: seat.id, seatId: seat.id, x: seat.x, y: seat.floorY ?? 0, z: seat.z, yaw: seat.yaw }));
  const all = [...seats, ...getDecorativeCrowdPoints(stadium)] as CrowdSlot[];
  const density = (point: CrowdSlot) => crowdDensity(point, stadium);
  return { stadium, seed, seats, all, density, teams: crowdTeams(stadium) };
}
const hex = (value: number) => '#' + value.toString(16).padStart(6, '0');

describe.each(['anfield', 'old-trafford', 'emirates', 'tottenham'])('%s seating areas', id => {
  const { stadium, seed, seats, all, density, teams } = crowdOf(id);
  const sectionOf = (point: CrowdSlot) => crowdSection(point, stadium);

  it('splits the stands into home end, main stand with hospitality, away block and family area', () => {
    const counts = seats.reduce<Record<string, number>>((sum, seat) => ({ ...sum, [sectionOf(seat)]: (sum[sectionOf(seat)] ?? 0) + 1 }), {});
    for (const section of ['home', 'main', 'hospitality', 'family', 'away', 'general'] as CrowdSection[]) expect(counts[section], section).toBeGreaterThan(40);
    const away = seats.filter(seat => sectionOf(seat) === 'away').map(seat => stadium.layout.seatById.get(seat.seatId!)!);
    expect(new Set(away.map(seat => seat.terraceId))).toEqual(new Set(['near-right']));
    // The away block sits on the pitch-centre side of the family area.
    const fieldX = stadium.layout.field!.centerX;
    const family = seats.filter(seat => sectionOf(seat) === 'family');
    expect(Math.max(...away.map(seat => Math.abs(seat.x - fieldX)))).toBeLessThan(Math.min(...family.map(seat => Math.abs(seat.x - fieldX))));
    expect(all.filter(point => point.id.startsWith('decor-far-')).every(point => sectionOf(point) === 'home')).toBe(true);
  });

  it('fills each area to its own density, and the saver profile only removes fans', () => {
    const base = populateCrowd(all, seed, false, density), low = populateCrowd(all, seed, true, density);
    const baseIds = new Set(base.map(point => point.id));
    expect(low.every(point => baseIds.has(point.id))).toBe(true);
    for (const section of ['home', 'away', 'general'] as CrowdSection[]) {
      const area = seats.filter(seat => sectionOf(seat) === section);
      const filled = area.filter(seat => baseIds.has(seat.id)).length / area.length;
      expect(filled, section).toBeGreaterThan(SECTION_DENSITY[section] - 0.08);
      expect(filled, section).toBeLessThan(SECTION_DENSITY[section] + 0.08);
    }
  });

  it('dresses fans deterministically with real variety and away colours only in the away block', () => {
    const fans = populateCrowd(all, seed, false, density).map(point => ({ point, look: dressFan(point, stadium, teams, seed) }));
    expect(fans.map(fan => fan.look)).toEqual(fans.map(fan => dressFan(fan.point, stadium, teams, seed)));
    const shirts = new Set(fans.map(fan => fan.look.palette[SLOT.shirt])), skins = new Set(fans.map(fan => fan.look.palette[SLOT.skin]));
    expect(shirts.size).toBeGreaterThan(10);
    expect(skins.size).toBe(6);
    for (const { look } of fans) {
      expect(look.palette).toHaveLength(12);
      // Winter wear, scarves and hats follow the outfit; a hat always has its distant stand-in.
      const hats = look.attachments.filter(key => ['beanie', 'cap', 'flatCap', 'bucket'].includes(key));
      expect(hats.length).toBeLessThanOrEqual(1);
      expect(look.attachments.includes('farHat')).toBe(hats.length === 1);
      if (look.outfit === 'puffer' || look.outfit === 'awayPuffer') expect(look.attachments).toContain('puffer');
      if (look.outfit === 'hoodie' || look.outfit === 'awayHoodie') expect(look.attachments).toContain('hood');
      if (look.outfit === 'scarf') expect(look.attachments).toContain('scarf');
      if (look.outfit === 'elder') expect(look.attachments).toContain('coat');
      if (look.outfit === 'suit') expect(look.attachments).toContain('suit');
      expect(look.attachments.includes('kidHead')).toBe(look.outfit === 'kid');
      expect(look.palette.every(value => Number.isInteger(value) && value >= 0 && value < 2 ** 24)).toBe(true);
      expect(look.away).toBe(look.section === 'away');
      if (look.outfit === 'kid') { expect(look.width).toBe(0.72); expect(look.height).toBe(0.72); }
      else { expect(look.width).toBeGreaterThanOrEqual(0.92); expect(look.width).toBeLessThanOrEqual(1.15); }
    }
    const awayShirts = fans.filter(fan => fan.look.outfit === 'away').map(fan => hex(fan.look.palette[SLOT.shirt]));
    expect(new Set(awayShirts)).toEqual(new Set([teams.awayKit.top]));
    expect(fans.filter(fan => fan.look.section === 'hospitality').some(fan => fan.look.outfit === 'suit')).toBe(true);
    const share = (key: string) => fans.filter(fan => fan.look.attachments.includes(key as never)).length / fans.length;
    expect(share('farHat')).toBeGreaterThan(0.1); expect(share('farHat')).toBeLessThan(0.4);
    for (const key of ['puffer', 'hood', 'scarf', 'beanie', 'cap', 'bucket', 'flatCap', 'coat', 'kidHead']) expect(share(key), key).toBeGreaterThan(0);
  });
});

it('switches away supporters to change colours when both home shirts are red', () => {
  expect(crowdTeams(getStadium('old-trafford')).awayKit.top).toBe('#efe9dc');
  expect(crowdTeams(getStadium('anfield')).awayKit.top).toBe('#f5f5f0');
  expect(crowdTeams(getStadium('emirates')).awayKit.top).toBe('#f5f5f0');
});
