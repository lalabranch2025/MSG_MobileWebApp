import type { StadiumLayout } from '../../../../shared/stadiums';

/** Lettering textures are drawn on a 1024 × 128 canvas; the sign keeps that 8:1 shape. */
export const LETTERING_ASPECT = 8;

/**
 * The club's tunnel sign ('THIS IS ANFIELD' and its counterparts) on a header board just
 * inside the pitch-side mouth. The red lintel over the mouth sits in the roof line, where
 * the tunnel ceiling hides it from inside and only its outer face shows from the deck.
 * The board instead hangs below the ceiling, behind the gate posts, and faces into the
 * tunnel (+z), so the sign reads overhead as players walk out towards the pitch.
 */
export function tunnelGateSign({ tunnel, gatePosts }: Pick<StadiumLayout, 'tunnel' | 'gatePosts'>) {
  // The board runs 2 cm into both walls and the ceiling, so no edge sits flush with them.
  const inner = tunnel.width - 2 * tunnel.wall, drop = 0.8, depth = 0.08;
  const postsBack = Math.max(tunnel.frontZ + 0.2, ...(gatePosts ?? []).map(post => post.z + post.depth / 2));
  const front = postsBack + 0.025;
  const width = inner - 0.32, height = width / LETTERING_ASPECT;
  return {
    board: {
      x: tunnel.x, y: tunnel.ceiling + 0.02 - (drop + 0.02) / 2, z: front + depth / 2,
      width: inner + 0.04, height: drop + 0.02, depth,
      bottom: tunnel.ceiling - drop,
    },
    // Centred on the visible part of the board, a few millimetres in front of its face.
    sign: { x: tunnel.x, y: tunnel.ceiling - drop / 2, z: front + depth + 0.005, width, height },
  };
}
