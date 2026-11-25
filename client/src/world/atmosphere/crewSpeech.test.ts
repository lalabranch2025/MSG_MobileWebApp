import { describe, expect, it } from 'vitest';
import { CREW_LINES, CREW_SPEECH, createCrewSpeechState, crewLine, stepCrewSpeech, turnToward, type SpeechCandidate } from './crewSpeech';

const options = { quiet: false, phase: 'live' as const, idOf: (index: number) => 'crew-' + index };
const steward = (index: number, distance: number, fade = 1): SpeechCandidate => ({ index, role: 'steward', distance, fade });

describe('crew speech bubbles', () => {
  it('has lines for every speaking role and phase, with no alcohol', () => {
    for (const phases of Object.values(CREW_LINES)) for (const lines of Object.values(phases)) {
      expect(lines.length).toBeGreaterThan(0);
      for (const line of lines) expect(line).not.toMatch(/맥주|술|와인|beer/i);
    }
  });

  it('lets only the nearest steward or vendor in range speak, one at a time', () => {
    const state = createCrewSpeechState();
    // Photographers and anyone outside 3 m stay silent.
    expect(stepCrewSpeech(state, [{ index: 0, role: 'photographer', distance: 1, fade: 1 }, steward(1, 3.5)], 0, options)).toBe(false);
    expect(state.speaker).toBe(-1);
    expect(stepCrewSpeech(state, [steward(1, 2.5), { index: 2, role: 'vendor', distance: 2, fade: 1 }], 0, options)).toBe(true);
    expect(state.speaker).toBe(2);
    expect(CREW_LINES.vendor.live).toContain(state.text);
    // Still talking: a closer steward does not interrupt.
    stepCrewSpeech(state, [steward(1, 0.5), { index: 2, role: 'vendor', distance: 2, fade: 1 }], 1, options);
    expect(state.speaker).toBe(2);
  });

  it('ends after four seconds and waits twenty before the same member speaks again', () => {
    const state = createCrewSpeechState(), near = [steward(4, 2)];
    stepCrewSpeech(state, near, 10, options);
    expect(state.speaker).toBe(4);
    stepCrewSpeech(state, near, 10 + CREW_SPEECH.seconds, options);
    expect(state.speaker).toBe(-1);
    stepCrewSpeech(state, near, 10 + CREW_SPEECH.cooldown - 0.1, options);
    expect(state.speaker).toBe(-1);
    stepCrewSpeech(state, near, 10 + CREW_SPEECH.cooldown, options);
    expect(state.speaker).toBe(4);
  });

  it('stays silent in quiet viewing and stops when the speaker fades', () => {
    const state = createCrewSpeechState();
    stepCrewSpeech(state, [steward(1, 2)], 0, { ...options, quiet: true });
    expect(state.speaker).toBe(-1);
    stepCrewSpeech(state, [steward(1, 2, 0.5)], 0, options);
    expect(state.speaker).toBe(-1);
    stepCrewSpeech(state, [steward(1, 2)], 0, options);
    expect(state.speaker).toBe(1);
    stepCrewSpeech(state, [steward(1, 1.2, 0.6)], 1, options);
    expect(state.speaker).toBe(-1);
  });

  it('picks the same line on every screen for the same greeting', () => {
    expect(crewLine('steward', 'post', 'steward-3', 0)).toBe(crewLine('steward', 'post', 'steward-3', 0));
    expect(CREW_LINES.steward.post).toContain(crewLine('steward', 'post', 'steward-3', 1));
  });

  it('turns a speaker toward the viewer the short way round, at a limited speed', () => {
    expect(turnToward(0, 1, 0.25)).toBeCloseTo(0.25);
    expect(turnToward(0.9, 1, 0.25)).toBe(1);
    // From 170 degrees to -170 degrees is 20 degrees through 180, not 340 the other way.
    const step = turnToward(Math.PI * 170 / 180, -Math.PI * 170 / 180, 0.1);
    expect(step).toBeCloseTo(Math.PI * 170 / 180 + 0.1);
    expect(CREW_SPEECH.turnSpeed * 1).toBeGreaterThan(Math.PI / 2); // a quarter turn takes under a second
  });
});
