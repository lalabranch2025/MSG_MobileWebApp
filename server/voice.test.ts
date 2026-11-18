import { createHmac } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { voiceGain, voiceHeight } from '../shared/voice.js';
import { createIceServers, RoomVoice } from './src/voice.js';
import type { Player } from '../shared/protocol.js';
import { getStadium } from '../shared/stadiums.js';

describe('proximity voice', () => {
  it('plays at full volume to two units and fades to silence at four', () => {
    expect([0, 2, 2.5, 3, 3.5, 4, 10, NaN].map(voiceGain)).toEqual([1, 1, 0.75, 0.5, 0.25, 0, 0, 0]);
  });

  it('includes tier height when pairing and tears down a link as a fan moves two rows higher', () => {
    const layout = getStadium('tottenham').layout;
    const seatAt = (row: number) => layout.seats.find(seat => seat.terraceId === 'far' && seat.row === row && seat.column === 2)!;
    const playerAt = (id: string, row: number): Player => ({
      ...seatAt(row), id, nickname: id, participantId: id, color: '#fff', seatId: seatAt(row).id,
      jumpAt: null, emote: null, emoteAt: 0,
    });
    const lower = playerAt('lower', 0), upper = playerAt('upper', 2);
    const players = new Map([[lower.id, lower], [upper.id, upper]]);
    const emit = vi.fn();
    const destination = { to: (_id: string) => destination, emit };
    const io = { to: (_id: string) => destination } as unknown as ConstructorParameters<typeof RoomVoice>[0];
    const room = new RoomVoice(io, () => [], player => voiceHeight(player, layout));
    expect(Math.hypot(lower.x - upper.x, lower.z - upper.z)).toBeLessThan(4);
    expect(Math.hypot(lower.x - upper.x, lower.z - upper.z, voiceHeight(lower, layout) - voiceHeight(upper, layout))).toBeGreaterThan(4);
    room.enable(lower, players);
    room.enable(upper, players);
    expect(emit).not.toHaveBeenCalled();
    Object.assign(upper, playerAt('upper', 1));
    room.updatePosition(upper, players);
    expect(emit.mock.calls.filter(([event]) => event === 'voicePeer')).toHaveLength(2);
    Object.assign(upper, playerAt('upper', 2));
    room.updatePosition(upper, players);
    expect(emit.mock.calls.filter(([event]) => event === 'voicePeerLeft')).toHaveLength(1);
  });

  it('uses host candidates locally and issues temporary TURN credentials for each socket when configured', () => {
    expect(createIceServers({})('alice')).toEqual([]);
    const secret = 'test-shared-key';
    const provide = createIceServers({
      VOICE_STUN_URLS: 'stun:example.test:3478', VOICE_TURN_SECRET: secret,
      VOICE_TURN_URLS: 'turn:example.test:3478, turns:example.test:5349?transport=tcp',
    });
    const [stun, turn] = provide('alice');
    expect(stun).toEqual({ urls: ['stun:example.test:3478'] });
    expect(turn.urls).toEqual(['turn:example.test:3478', 'turns:example.test:5349?transport=tcp']);
    const [expires, id] = turn.username!.split(':');
    expect(id).toBe('alice');
    expect(Math.abs(Number(expires) - Date.now() / 1000 - 3600)).toBeLessThan(2);
    expect(turn.credential).toBe(createHmac('sha1', secret).update(turn.username!).digest('base64'));
    expect(provide('bob')[1].credential).not.toBe(turn.credential);
    expect(() => createIceServers({ VOICE_TURN_URLS: 'turn:example.test' })).toThrow('VOICE_TURN_SECRET');
    expect(() => createIceServers({ VOICE_STUN_URLS: 'https://example.test' })).toThrow('scheme');
  });
});
