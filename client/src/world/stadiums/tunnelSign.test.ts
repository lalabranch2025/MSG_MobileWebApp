import { describe, expect, it } from 'vitest';
import { PLAYABLE_STADIUMS } from '../../../../shared/stadiums';
import { LETTERING_ASPECT, tunnelGateSign } from './tunnelSign';

describe('tunnel gate sign', () => {
  for (const stadium of PLAYABLE_STADIUMS) {
    it(stadium.id + ': hangs inside the mouth, under the ceiling and above every head', () => {
      const { tunnel, gatePosts } = stadium.layout;
      const { board, sign } = tunnelGateSign(stadium.layout);
      const inner = tunnel.width / 2 - tunnel.wall;
      // The old sign sat at y 4.18-4.71: above the ceiling's underside, so the roof hid it.
      expect(sign.y + sign.height / 2).toBeLessThan(tunnel.ceiling);
      expect(sign.y - sign.height / 2).toBeGreaterThan(board.bottom);
      expect(board.bottom).toBeGreaterThan(3.2);
      expect(board.y + board.height / 2).toBeGreaterThan(tunnel.ceiling);
      // Behind the lintel (frontZ ± 0.2) and the gate posts, in front of the first ceiling light.
      const boardFront = board.z - board.depth / 2;
      expect(boardFront).toBeGreaterThan(tunnel.frontZ + 0.2);
      for (const post of gatePosts ?? []) expect(boardFront).toBeGreaterThan(post.z + post.depth / 2);
      expect(sign.z).toBeGreaterThan(board.z + board.depth / 2);
      expect(sign.z).toBeLessThan(tunnel.frontZ + 1);
      // Wall to wall across the tunnel, with the lettering inside the walls at its drawn shape.
      expect(board.width / 2).toBeGreaterThan(inner);
      expect(Math.abs(sign.x - tunnel.x) + sign.width / 2).toBeLessThan(inner);
      expect(sign.width / sign.height).toBeCloseTo(LETTERING_ASPECT);
    });
  }
});
