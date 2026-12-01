import { BoxGeometry, SphereGeometry } from 'three';
import { geometryBatch } from './batch';
import { canvasTexture, FONT } from './pubArt';

/**
 * A Korean street vendor's stall (노점) selling club merchandise at the dead end of the
 * chicken shop's alley: a steel-pipe frame under an orange tarpaulin, a hand-lettered sign,
 * goods clipped to a wire grid, a plywood counter on plastic crates with red baskets, bare
 * bulbs on a wire and a cart wheel at each end. Its own space: counter toward +z, 3.0 m wide
 * (x), 1.6 m deep (z). `main` and `trim` are the club colours of the goods.
 */
const C = { tarp: '#ef7d1a', tarpDark: '#c9620f', pipe: '#8d9399', ply: '#b9925a', crateBlue: '#2f6fb3', crateYellow: '#e2b42a',
  basket: '#d7302a', grid: '#2b2f33', bulb: '#fff0c0', blueTarp: '#2a62b8', stool: '#2f6fb3', tyre: '#1c1e22', rim: '#aeb4bb' };

export function buildStreetStall(colours: { main: string; trim: string }) {
  const solid = geometryBatch(), glow = geometryBatch(), { main, trim } = colours;
  const halfW = 1.5, back = -0.8, front = 0.8, eave = 2.05, top = 2.35;
  // Pipe frame and the tarpaulin: back and side walls, and a roof sloping down to the front.
  for (const x of [-halfW, halfW]) for (const z of [back, front]) solid.cylinder(x, (z < 0 ? top : eave) / 2, z, 0.03, z < 0 ? top : eave, C.pipe);
  for (const z of [back, front]) solid.box(0, z < 0 ? top : eave, z, halfW * 2, 0.05, 0.05, C.pipe);
  solid.box(0, top / 2 + 0.2, back - 0.02, halfW * 2, top - 0.4, 0.03, C.tarp);
  for (const x of [-halfW - 0.02, halfW + 0.02]) solid.box(x, 1.3, back + 0.45, 0.03, 1.7, 0.9, C.tarp);
  const run = front - back + 0.35, rise = top - eave + 0.07, slope = Math.hypot(run, rise);
  solid.add(new BoxGeometry(halfW * 2 + 0.3, 0.04, slope), C.tarp, 0, top - rise / 2 + 0.04, back + run / 2, Math.atan2(rise, run));
  // The front flap hangs from the eave, with a darker hem.
  solid.box(0, eave - 0.13, front + 0.33, halfW * 2 + 0.3, 0.2, 0.03, C.tarp);
  solid.box(0, eave - 0.25, front + 0.335, halfW * 2 + 0.3, 0.05, 0.03, C.tarpDark);
  // Bare bulbs on a wire under the eave.
  solid.box(0, eave - 0.3, front + 0.2, halfW * 2, 0.012, 0.012, C.grid);
  for (const x of [-1.0, 0, 1.0]) { solid.box(x, eave - 0.35, front + 0.2, 0.04, 0.08, 0.04, C.grid); glow.add(new SphereGeometry(0.075, 8, 6), C.bulb, x, eave - 0.44, front + 0.2); }
  // Wire grid on the back with shirts and scarves clipped to it.
  for (let i = 0; i <= 10; i++) solid.box(-1.3 + i * 0.26, 1.45, back + 0.06, 0.015, 1.3, 0.015, C.grid);
  for (let i = 0; i <= 5; i++) solid.box(0, 0.8 + i * 0.26, back + 0.06, 2.6, 0.015, 0.015, C.grid);
  for (const [x, colour] of [[-0.85, main], [0, trim], [0.85, main]] as const) {
    const mark = colour === main ? trim : main;
    solid.box(x, 1.62, back + 0.1, 0.48, 0.6, 0.03, colour);
    for (const s of [-1, 1]) solid.add(new BoxGeometry(0.23, 0.17, 0.03), colour, x + s * 0.31, 1.83, back + 0.1, 0, 0, s * -0.5);
    solid.box(x, 1.6, back + 0.12, 0.1, 0.22, 0.01, mark);
  }
  for (const [x, drop] of [[-1.28, 0.7], [-0.43, 0.55], [0.43, 0.62], [1.28, 0.7]] as const) {
    solid.box(x, 1.25 - drop / 2 + 0.35, back + 0.1, 0.13, drop, 0.02, x < 0 ? main : trim);
    solid.box(x, 1.6 - drop + 0.03, back + 0.1, 0.13, 0.05, 0.025, x < 0 ? trim : main);
  }
  // Counter: plywood on plastic crates, a blue tarp skirt, red baskets of caps and folded scarves.
  for (const [x, colour] of [[-1.05, C.crateBlue], [-0.35, C.crateYellow], [0.35, C.crateBlue], [1.05, C.crateYellow]] as const)
    for (const y of [0.16, 0.48]) solid.box(x, y, 0.3, 0.6, 0.3, 0.42, colour);
  solid.box(0, 0.67, 0.3, 2.9, 0.04, 0.9, C.ply);
  solid.box(0, 0.36, 0.76, 2.9, 0.6, 0.02, C.blueTarp);
  for (let index = 0; index < 3; index++) {
    const x = -1.0 + index * 0.62;
    solid.cylinder(x, 0.73, 0.42, 0.24, 0.08, C.basket);
    solid.cylinder(x, 0.775, 0.42, 0.2, 0.01, '#8f1d19');
    for (const [dx, dz, colour] of [[-0.07, 0.03, main], [0.08, -0.04, trim]] as const) {
      solid.add(new SphereGeometry(0.1, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), colour, x + dx, 0.78, 0.42 + dz);
      solid.box(x + dx, 0.79, 0.42 + dz + 0.11, 0.16, 0.02, 0.1, colour);
    }
  }
  for (let stack = 0; stack < 2; stack++) for (let layer = 0; layer < 4 - stack; layer++)
    solid.box(0.95 + stack * 0.36, 0.72 + layer * 0.055, 0.4, 0.3, 0.05, 0.42, (stack + layer) % 2 ? trim : main);
  // A hand cart's wheels at each end, and the vendor's blue plastic stool behind the counter.
  for (const x of [-halfW - 0.06, halfW + 0.06]) {
    solid.cylinder(x, 0.3, -0.25, 0.3, 0.07, C.tyre, 0, Math.PI / 2);
    solid.cylinder(x + Math.sign(x) * 0.01, 0.3, -0.25, 0.12, 0.08, C.rim, 0, Math.PI / 2);
  }
  solid.cylinder(-0.55, 0.2, -0.4, 0.17, 0.4, C.stool);
  return { solid: solid.finish(), glow: glow.finish() };
}

/** Hand-lettered sign board above the flap, in the yellow and red of a market stall. */
export function streetStallSignArt() {
  return canvasTexture(1024, 224, c => {
    c.fillStyle = '#ffd92e'; c.fillRect(0, 0, 1024, 224);
    c.strokeStyle = '#d7231c'; c.lineWidth = 12; c.strokeRect(10, 10, 1004, 204);
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillStyle = '#d7231c'; c.font = `900 108px ${FONT}`; c.fillText('응원 굿즈', 512, 90, 940);
    c.fillStyle = '#1c2a6b'; c.font = `800 44px ${FONT}`; c.fillText('유니폼 · 모자 · 로켓배송', 512, 176, 940);
  });
}

/** Price cards as street vendors write them: black marker on torn cardboard. */
export function streetStallPriceArt() {
  return canvasTexture(512, 256, c => {
    c.fillStyle = '#c9a877'; c.fillRect(0, 0, 512, 256);
    c.fillStyle = '#1b1b1b'; c.textAlign = 'left'; c.textBaseline = 'middle'; c.font = `900 58px ${FONT}`;
    c.fillText('유니폼 89,000', 28, 70, 460); c.fillText('모자   32,000', 28, 150, 460);
    c.fillStyle = '#d7231c'; c.font = `900 40px ${FONT}`; c.fillText('E 키 · 눌러서 구경', 28, 220, 460);
  });
}
