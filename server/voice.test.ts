import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { voiceGain } from '../shared/voice.js';
import { createIceServers } from './src/voice.js';

describe('proximity voice', () => {
  it('plays at full volume to two units and fades to silence at four', () => {
    expect([0, 2, 2.5, 3, 3.5, 4, 10, NaN].map(voiceGain)).toEqual([1, 1, 0.75, 0.5, 0.25, 0, 0, 0]);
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
