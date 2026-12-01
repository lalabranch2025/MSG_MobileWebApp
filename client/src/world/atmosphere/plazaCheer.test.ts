import { describe, expect, it } from 'vitest';
import { answerPlazaCheer, type PlazaClap } from './plazaCheer';
import { clappingPose } from './plazaPoses';

const guest = { x: 10, z: 50 }, at = 10_000;
const fan = (x: number, z: number, fade = 1) => ({ moment: { x, z }, fade, clap: undefined as PlazaClap | undefined });

describe('plaza applause', () => {
  it('gives the closest visible fan four beats and its neighbour the last two', () => {
    const walkers = [fan(15, 50), fan(11, 50), fan(10.9, 50, 0), fan(30, 54)];
    answerPlazaCheer(walkers, guest, at, at + 100);
    const [echo, lead, hidden, far] = walkers;
    expect(lead.clap?.face).toEqual(guest);
    const { startsAt, endsAt } = lead.clap!;
    expect(echo.clap).toEqual({ face: guest, startsAt: (startsAt + endsAt) / 2, endsAt });
    expect(hidden.clap).toBeUndefined();
    expect(far.clap).toBeUndefined();
    expect(clappingPose(0).armR[0]).toBeGreaterThan(0);
    const beat = (endsAt - startsAt) / 4;
    expect(clappingPose(beat / 2).armR[0]).toBeLessThan(-0.6);
    expect(clappingPose(2.5 * beat)).toEqual(clappingPose(0.5 * beat));
    answerPlazaCheer(walkers, guest, at + 800, at + 800);
    expect(lead.clap!.endsAt).toBe(endsAt);
  });

  it('uses a lone fan in saver mode and leaves hidden walkers on their routines', () => {
    const walkers = [fan(11, 50), fan(13, 52), fan(14, 52)];
    answerPlazaCheer(walkers, guest, at, at, [1]);
    expect(walkers.map(walker => Boolean(walker.clap))).toEqual([false, true, false]);
  });

  it('ignores a cheer from the market, a stale emote, and an empty or distant group', () => {
    const walkers = [fan(12, 38), fan(20, 53)];
    answerPlazaCheer(walkers, { x: 12, z: 35 }, at, at);
    answerPlazaCheer(walkers, { x: 10, z: 39 }, at, at + 3000);
    answerPlazaCheer(walkers, { x: -10, z: 52 }, at, at);
    expect(walkers.every(walker => !walker.clap)).toBe(true);
  });
});
