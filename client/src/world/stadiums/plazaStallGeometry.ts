import { BoxGeometry, BufferAttribute, BufferGeometry, SphereGeometry } from 'three';
import { geometryBatch } from '../venues/batch';
import { canvasTexture, FONT } from '../venues/pubArt';

/**
 * Coupang Eats livery, matched by eye to the app and rider bags: a white van, the sky-blue
 * of the "eats" lettering and the five wordmark colours. Lettering is drawn as text; no
 * official logo file is used.
 */
export const EATS = { white: '#f7f8fa', blue: '#0aa5ef', blueDark: '#0787c6', brown: '#4d2b1a',
  red: '#e5262b', yellow: '#f7a600', green: '#72bf44', glass: '#bfe6f7', tyre: '#1c1e22', steel: '#aeb4bb',
  glow: '#ffdf9e', kraft: '#c99a5b', bulb: '#fff3c4' };
const WORDMARK: readonly (readonly [string, string])[] = [
  ['c', EATS.brown], ['o', EATS.brown], ['u', EATS.brown], ['p', EATS.red], ['a', EATS.yellow], ['n', EATS.green], ['g', EATS.blue],
];
const ROUND = `"Arial Rounded MT Bold", "Nunito", ${FONT}`;

/** Draws "coupang eats" centred on (x, y); returns nothing, like the canvas text calls. */
function wordmark(c: CanvasRenderingContext2D, x: number, y: number, size: number, eats: string = EATS.blue) {
  c.font = `800 ${size}px ${ROUND}`; c.textAlign = 'left'; c.textBaseline = 'middle';
  const gap = size * 0.3, coupang = WORDMARK.reduce((sum, [letter]) => sum + c.measureText(letter).width, 0);
  let cursor = x - (coupang + gap + c.measureText('eats').width) / 2;
  for (const [letter, colour] of WORDMARK) { c.fillStyle = colour; c.fillText(letter, cursor, y); cursor += c.measureText(letter).width; }
  c.fillStyle = eats; c.fillText('eats', cursor + gap, y);
}

/** The wordmark alone on a white board: the roof sign over the hatch and the plate on the nose. */
export function truckSignArt() {
  return canvasTexture(1024, 200, c => {
    c.fillStyle = EATS.white; c.fillRect(0, 0, 1024, 200);
    wordmark(c, 512, 104, 128);
  });
}

/**
 * Lettering planes on the food bus, in the model's own space (nose toward +z, counter on +x;
 * foodBusModel.test.ts checks each lies just in front of the panel it covers): the Coupang
 * Eats panel over the side board's plate, the destination blind over the cab and the menu
 * at the front end of the upper deck.
 */
export const BUS_SIGN = { x: 1.196, y: 2.85, z: -0.1, width: 3.28, height: 0.46 } as const;
export const BUS_FRONT_SIGN = { y: 2.885, z: 2.315, width: 1.13, height: 0.22 } as const;
export const BUS_MENU = { x: 1.13, y: 2.85, z: 1.975, width: 0.48, height: 0.64 } as const;

/** The wordmark on a white panel inside the food bus's gold-framed side board (3.28 x 0.46 m). */
export function busSignArt() {
  return canvasTexture(1024, 144, c => {
    c.fillStyle = EATS.white; c.fillRect(0, 0, 1024, 144);
    wordmark(c, 512, 76, 96);
  });
}

/** Long side of the van: the wordmark over the blue skirt line. */
export function truckSideArt() {
  return canvasTexture(1024, 384, c => {
    c.fillStyle = EATS.white; c.fillRect(0, 0, 1024, 384);
    wordmark(c, 512, 150, 132);
    c.fillStyle = EATS.brown; c.textAlign = 'center'; c.font = `700 44px ${ROUND}`;
    c.fillText('kick-off chicken  ·  경기 전에 도착하는 치킨', 512, 286, 940);
  });
}

/** Tail of the van, facing the square: what fans read on their way back in for kick-off. */
export function truckRearArt() {
  return canvasTexture(512, 512, c => {
    c.fillStyle = EATS.blue; c.fillRect(0, 0, 512, 512);
    c.fillStyle = EATS.white; c.beginPath(); c.roundRect(34, 34, 444, 190, 28); c.fill();
    wordmark(c, 256, 132, 62);
    c.fillStyle = EATS.white; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = `800 62px ${ROUND}`; c.fillText('경기 보며 주문', 256, 300, 440);
    c.font = `700 38px ${ROUND}`; c.fillText('와우 회원 무료배달', 256, 372, 440);
    c.font = `700 30px ${ROUND}`; c.fillText('주문은 옆 창구에서  →', 256, 446, 440);
  });
}

/** Menu panel beside the hatch. Prices are examples and match the order window. */
export function truckMenuArt() {
  return canvasTexture(384, 512, c => {
    c.fillStyle = '#2b2f36'; c.fillRect(0, 0, 384, 512);
    c.fillStyle = EATS.blue; c.fillRect(0, 0, 384, 78);
    c.fillStyle = EATS.white; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `800 40px ${ROUND}`;
    c.fillText('MENU', 192, 42);
    c.textAlign = 'left'; c.font = `700 30px ${FONT}`;
    [['킥오프 후라이드', '19,000'], ['하프타임 양념', '20,000'], ['골든골 반반', '21,000'], ['응원석 세트', '25,000']].forEach(([name, price], index) => {
      const y = 140 + index * 86;
      c.fillStyle = '#f4f1ea'; c.fillText(name, 26, y, 230);
      c.fillStyle = EATS.yellow; c.textAlign = 'right'; c.fillText(price, 358, y); c.textAlign = 'left';
      c.fillStyle = '#4a5059'; c.fillRect(26, y + 34, 332, 2);
    });
    c.fillStyle = '#9fd9f7'; c.textAlign = 'center'; c.font = `700 24px ${FONT}`; c.fillText('E 키 · 눌러서 주문', 192, 478);
  });
}

/**
 * The code-built van's hatch awning, in its own space (nose toward +z, hatch on -x): hinged at
 * `hingeY`, `length` along z centred on `z`, `reach` out at `tilt` below level. The van is only
 * drawn until the Blender food bus loads (PlazaStalls.tsx), so it keeps its own awning.
 */
export const VAN_AWNING = { z: -0.75, length: 2.88, reach: 1.25, tilt: 0.32, hingeY: 2.94 } as const;

/**
 * The van in its own space: nose toward +z, 5.4 m long, 2.2 m wide, serving hatch on its
 * right side (-x). `solid` takes scene light; `glow` is unlit (lamps, the lit hatch).
 */
export function buildFoodTruck() {
  const solid = geometryBatch(), glow = geometryBatch();
  const E = EATS, side = -1.1;
  // Running gear.
  solid.box(0, 0.52, 0, 2.0, 0.2, 5.2, E.tyre);
  for (const x of [-0.98, 0.98]) for (const z of [-1.7, 1.75]) {
    solid.cylinder(x, 0.4, z, 0.4, 0.26, E.tyre, 0, Math.PI / 2);
    solid.cylinder(x + Math.sign(x) * 0.02, 0.4, z, 0.2, 0.27, E.steel, 0, Math.PI / 2);
  }
  // Kitchen box with the blue skirt, and the lower cab in front of it.
  solid.box(0, 1.86, -0.75, 2.2, 2.2, 3.9, E.white);
  solid.box(0, 0.92, -0.75, 2.22, 0.46, 3.92, E.blue);
  solid.box(0, 2.99, -0.75, 2.24, 0.08, 3.94, E.blueDark);
  solid.box(0, 1.2, 1.95, 2.14, 1.16, 1.5, E.white);
  solid.box(0, 0.86, 1.95, 2.16, 0.36, 1.52, E.blue);
  solid.box(0, 2.15, 1.82, 2.08, 0.78, 1.24, E.white);
  solid.box(0, 2.56, 1.82, 2.12, 0.07, 1.3, E.blueDark);
  solid.box(0, 2.14, 2.45, 1.86, 0.6, 0.04, E.glass);
  for (const x of [-1.05, 1.05]) solid.box(x, 2.14, 1.86, 0.04, 0.56, 0.86, E.glass);
  solid.box(0, 0.62, 2.74, 2.16, 0.22, 0.12, E.steel);
  for (const x of [-0.78, 0.78]) glow.box(x, 1.02, 2.71, 0.34, 0.2, 0.03, E.bulb);
  for (const x of [-0.92, 0.92]) glow.box(x, 1.0, -2.71, 0.2, 0.34, 0.03, '#ff5a4e');
  // Roof sign over the hatch (its lettering is a plane in the scene), an extractor cowl and a vent.
  solid.box(side + 0.1, 3.31, VAN_AWNING.z, 0.07, 0.58, 2.72, E.blueDark);
  for (const z of [-1.2, 1.2]) solid.box(side + 0.1, 3.06, VAN_AWNING.z + z, 0.05, 0.1, 0.05, E.steel);
  // Roof: an extractor cowl and a vent, as on a working kitchen van.
  solid.box(0.5, 3.14, -1.8, 0.7, 0.22, 0.7, E.steel);
  solid.cylinder(0.3, 3.2, -0.1, 0.16, 0.36, E.steel);
  // Serving hatch: a lit opening, steel counter, a striped awning on two stays.
  const { z: hatchZ, length, reach, tilt, hingeY } = VAN_AWNING, stripes = 9, strip = length / stripes;
  solid.box(side - 0.02, 1.98, hatchZ, 0.06, 1.14, length - 0.14, E.blueDark);
  glow.box(side - 0.06, 1.98, hatchZ, 0.02, 1.0, length - 0.28, E.glow);
  solid.box(side - 0.24, 1.44, hatchZ, 0.52, 0.06, length - 0.1, E.steel);
  for (let index = 0; index < stripes; index++) {
    const z = hatchZ - length / 2 + strip * (index + 0.5);
    solid.add(new BoxGeometry(reach, 0.05, strip), index % 2 ? E.white : E.blue,
      side - Math.cos(tilt) * reach / 2, hingeY - Math.sin(tilt) * reach / 2, z, 0, 0, tilt);
  }
  const lipX = side - Math.cos(tilt) * reach, lipY = hingeY - Math.sin(tilt) * reach;
  solid.box(lipX, lipY - 0.09, hatchZ, 0.04, 0.2, length, E.blue);
  for (const z of [-2.15, 0.65]) solid.add(new BoxGeometry(1.2, 0.035, 0.035), E.steel, side - 0.45, 2.1, z, 0, 0, -0.8);
  for (let index = 0; index < 8; index++) glow.box(lipX - 0.03, lipY - 0.24, -2.05 + index * 0.372, 0.07, 0.07, 0.07, E.bulb);
  // On the counter: kraft chicken boxes, cups and the blue delivery bag.
  for (const [z, layers] of [[-1.7, 3], [-1.38, 2]] as const) for (let layer = 0; layer < layers; layer++)
    solid.box(side - 0.26, 1.53 + layer * 0.13, z, 0.3, 0.12, 0.26, layer % 2 ? '#b98748' : E.kraft);
  for (const z of [-0.2, 0.02]) { solid.cylinder(side - 0.3, 1.56, z, 0.055, 0.18, E.red); solid.cylinder(side - 0.3, 1.66, z, 0.06, 0.02, E.white); }
  solid.box(side - 0.24, 1.66, 0.34, 0.34, 0.38, 0.34, E.blue);
  solid.box(side - 0.24, 1.86, 0.34, 0.36, 0.04, 0.36, E.blueDark);
  // The cook at the hatch: apron, cap and arms resting on the counter.
  solid.box(side - 0.1, 1.78, -0.75, 0.24, 0.6, 0.46, E.white);
  solid.box(side - 0.23, 1.72, -0.75, 0.02, 0.46, 0.36, E.blue);
  solid.add(new SphereGeometry(0.16, 10, 8), '#d9a57f', side - 0.1, 2.22, -0.75);
  solid.box(side - 0.1, 2.36, -0.75, 0.3, 0.1, 0.3, E.blue);
  solid.box(side - 0.27, 2.32, -0.75, 0.14, 0.03, 0.26, E.blueDark);
  return { solid: solid.finish(), glow: glow.finish() };
}

/** British street-market colours: painted timber, canvas, chalk, warm festoon bulbs. */
export const MARKET = { timber: '#7a5a3c', timberDark: '#4f3a28', canvas: '#f3ead6', cloth: '#efe3c8', iron: '#2b2d31',
  chalk: '#23302b', bulb: '#ffe2a0', crate: '#b48a57', union: '#2f4f8f', mustard: '#e6b23c' };
export interface StallColours { main: string; trim: string }

function triangle(a: readonly number[], b: readonly number[], c: readonly number[]) {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array([...a, ...b, ...c]), 3));
  geometry.computeVertexNormals();
  return geometry;
}

/** A Victorian pub's woods and metals, matching the room (PubGeometry.ts). */
const PUB_SHOP = { mahogany: '#4a2c1a', dark: '#2e1b10', panel: '#5a3722', brass: '#c9a045', green: '#1f4a3a', baize: '#245c46',
  cream: '#e9dfc6', tweed: '#6b6456', lamp: '#ffe2a6' };

/**
 * The pub's club shop in its own space: front toward +z, 2.2 m wide, 0.5 m deep. A mahogany
 * dresser as in a Victorian pub: a panelled cupboard with brass knobs, a worktop with a green
 * baize runner, an upper hutch under a stepped cornice, and a gilt-lettered sign board with a
 * brass picture lamp. It carries bar scarves on brass hooks, shirts on a brass rail, flat
 * caps on stands, rosettes and an antique brass till, in the club's colours, under a line of
 * bunting on the wall.
 */
export function buildMerchShelf(colours: StallColours) {
  const solid = geometryBatch(), glow = geometryBatch(), P = PUB_SHOP, { main, trim } = colours;
  const front = 0.25, back = -0.25;
  // Cupboard: plinth, carcass and three panelled doors with brass knobs.
  solid.box(0, 0.05, 0, 2.24, 0.1, 0.54, P.dark);
  solid.box(0, 0.48, 0, 2.2, 0.76, 0.5, P.mahogany);
  for (const x of [-0.72, 0, 0.72]) {
    solid.box(x, 0.48, front + 0.005, 0.62, 0.62, 0.02, P.dark);
    solid.box(x, 0.48, front + 0.012, 0.5, 0.5, 0.02, P.panel);
    solid.add(new SphereGeometry(0.025, 8, 6), P.brass, x + 0.26, 0.5, front + 0.04);
  }
  // Worktop with a moulded edge and a green baize runner.
  solid.box(0, 0.885, 0.02, 2.28, 0.05, 0.58, P.dark);
  solid.box(0, 0.855, front + 0.045, 2.28, 0.02, 0.03, P.brass);
  solid.box(0, 0.913, 0.04, 2.0, 0.008, 0.42, P.baize);
  // Hutch: green-painted back, uprights, a shelf with a brass gallery rail, and the cornice.
  solid.box(0, 1.46, back + 0.025, 2.2, 1.1, 0.05, P.green);
  for (const x of [-1.07, 1.07]) solid.box(x, 1.46, back + 0.14, 0.06, 1.1, 0.28, P.mahogany);
  solid.box(0, 1.4, back + 0.14, 2.14, 0.04, 0.28, P.mahogany);
  solid.box(0, 1.44, back + 0.27, 2.08, 0.012, 0.012, P.brass);
  solid.box(0, 2.03, back + 0.16, 2.26, 0.06, 0.34, P.mahogany);
  solid.box(0, 2.09, back + 0.18, 2.36, 0.06, 0.4, P.dark);
  solid.box(0, 2.055, back + 0.335, 2.26, 0.012, 0.012, P.brass);
  // Sign board over the cornice (its lettering is a plane in the scene) and a brass picture lamp.
  solid.box(0, 2.31, back + 0.1, 1.9, 0.38, 0.05, P.green);
  for (const y of [2.13, 2.49]) solid.box(0, y, back + 0.1, 1.96, 0.03, 0.07, P.brass);
  solid.box(0, 2.56, back + 0.2, 0.03, 0.03, 0.24, P.brass);
  solid.cylinder(0, 2.55, back + 0.33, 0.035, 0.5, P.brass, 0, Math.PI / 2);
  glow.box(0, 2.525, back + 0.33, 0.44, 0.012, 0.04, P.lamp);
  // Upper bay: shirts on a brass rail.
  solid.cylinder(0, 1.96, back + 0.2, 0.012, 2.06, P.brass, 0, Math.PI / 2);
  for (const [x, colour] of [[-0.68, main], [0, trim], [0.68, main]] as const) {
    const mark = colour === main ? trim : main;
    solid.box(x, 1.68, back + 0.2, 0.4, 0.46, 0.03, colour);
    for (const s of [-1, 1]) solid.add(new BoxGeometry(0.19, 0.15, 0.03), colour, x + s * 0.26, 1.84, back + 0.2, 0, 0, s * -0.5);
    solid.box(x, 1.67, back + 0.22, 0.09, 0.19, 0.01, mark);
    solid.box(x, 1.895, back + 0.22, 0.16, 0.04, 0.012, mark);
    for (const s of [-1, 1]) solid.add(new BoxGeometry(0.035, 0.15, 0.032), mark, x + s * 0.335, 1.8, back + 0.2, 0, 0, s * -0.5);
  }
  // Lower bay: bar scarves (bands across) hanging from brass hooks under the shelf.
  for (let index = 0; index < 7; index++) {
    const x = -0.84 + index * 0.28, drop = 0.4 - (index % 2) * 0.05;
    solid.add(new SphereGeometry(0.018, 6, 5), P.brass, x, 1.36, back + 0.1);
    for (let band = 0; band < 5; band++)
      solid.box(x, 1.34 - drop * (band + 0.5) / 5, back + 0.09, 0.16, drop / 5, 0.02, (band + index) % 2 ? trim : main);
    solid.box(x, 1.33 - drop, back + 0.09, 0.16, 0.025, 0.022, P.cream);
  }
  // On the baize: folded scarves, flat caps on stands (one tweed, as on a market barrow), a tin of badges.
  for (let stack = 0; stack < 2; stack++) for (let layer = 0; layer < 4 - stack; layer++)
    solid.box(-0.8 + stack * 0.34, 0.945 + layer * 0.055, 0.06, 0.28, 0.05, 0.36, (stack + layer) % 2 ? trim : main);
  for (const [x, colour] of [[0.02, main], [0.36, P.tweed]] as const) {
    solid.cylinder(x, 0.97, 0.06, 0.03, 0.1, P.dark);
    solid.add(new SphereGeometry(0.13, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), colour, x, 1.02, 0.05);
    solid.box(x, 1.03, 0.2, 0.2, 0.02, 0.1, colour);
  }
  solid.cylinder(-0.22, 0.94, 0.14, 0.07, 0.05, P.brass);
  // An antique brass till: drawer, sloped keyboard with cream keys, a raised price window and a crank.
  solid.box(0.8, 0.96, 0.03, 0.36, 0.1, 0.34, P.dark);
  solid.box(0.8, 1.07, -0.02, 0.32, 0.14, 0.24, P.brass);
  solid.add(new BoxGeometry(0.32, 0.02, 0.16), P.brass, 0.8, 1.06, 0.14, 0.5);
  for (let row = 0; row < 2; row++) for (let key = 0; key < 4; key++)
    solid.cylinder(0.695 + key * 0.07, 1.075 - row * 0.03, 0.115 + row * 0.055, 0.02, 0.02, P.cream);
  solid.box(0.8, 1.21, -0.06, 0.26, 0.14, 0.1, P.brass);
  solid.box(0.8, 1.21, -0.005, 0.2, 0.08, 0.01, P.cream);
  solid.cylinder(0.985, 1.07, 0, 0.012, 0.06, P.brass, 0, Math.PI / 2);
  solid.box(1.015, 1.11, 0, 0.012, 0.1, 0.012, P.brass);
  solid.add(new SphereGeometry(0.02, 6, 5), P.dark, 1.015, 1.17, 0);
  solid.add(new SphereGeometry(0.025, 8, 6), P.brass, 0.8, 0.96, 0.21);
  // Bunting on the wall above, pennants in the club's colours and cream.
  const pennants = [main, P.cream, trim === P.cream ? P.brass : trim, P.cream];
  solid.box(0, 2.86, back - 0.06, 3.3, 0.012, 0.012, P.dark);
  for (let index = 0; index < 15; index++) {
    const t = (index + 0.5) / 15, x = -1.6 + t * 3.2, y = 2.86 - Math.sin(t * Math.PI) * 0.16, z = back - 0.05;
    const a = [x - 0.1, y, z], b = [x + 0.1, y, z], c = [x, y - 0.24, z], colour = pennants[index % pennants.length];
    solid.add(triangle(a, b, c), colour, 0, 0, 0); solid.add(triangle(a, c, b), colour, 0, 0, 0);
  }
  // Rosettes pinned to the uprights.
  for (const [x, colour] of [[-1.07, main], [1.07, trim]] as const) {
    solid.cylinder(x, 1.72, back + 0.3, 0.085, 0.02, colour, Math.PI / 2);
    solid.cylinder(x, 1.72, back + 0.315, 0.04, 0.02, P.cream, Math.PI / 2);
    for (const s of [-1, 1]) solid.add(new BoxGeometry(0.035, 0.16, 0.012), colour, x + s * 0.03, 1.6, back + 0.3, 0, 0, s * 0.2);
  }
  return { solid: solid.finish(), glow: glow.finish() };
}

/** The club shop's sign board: gilt serif lettering on pub green, as on the pub's own fascia. */
export function clubShopSignArt() {
  return canvasTexture(1024, 192, c => {
    c.fillStyle = PUB_SHOP.green; c.fillRect(0, 0, 1024, 192);
    c.strokeStyle = PUB_SHOP.brass; c.lineWidth = 5; c.strokeRect(14, 14, 996, 164);
    c.fillStyle = '#d9b45a'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = `800 92px Georgia, "Times New Roman", ${FONT}`; c.fillText('THE CLUB SHOP', 512, 84, 920);
    c.fillStyle = PUB_SHOP.cream; c.font = `600 30px Georgia, ${FONT}`; c.fillText('SCARVES  ·  SHIRTS  ·  CAPS', 512, 150, 920);
  });
}

/** A cream price card in a brass frame on the worktop. */
export function clubShopPriceArt() {
  return canvasTexture(384, 448, c => {
    c.fillStyle = PUB_SHOP.brass; c.fillRect(0, 0, 384, 448);
    c.fillStyle = PUB_SHOP.cream; c.fillRect(16, 16, 352, 416);
    c.fillStyle = PUB_SHOP.green; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = `800 46px Georgia, ${FONT}`; c.fillText('Price List', 192, 66);
    c.fillRect(70, 100, 244, 3);
    c.font = `700 34px Georgia, ${FONT}`; c.fillStyle = '#2e1b10';
    [['머플러', '25,000'], ['유니폼', '89,000'], ['모자', '32,000']].forEach(([name, price], index) => {
      c.textAlign = 'left'; c.fillText(name, 44, 160 + index * 70); c.textAlign = 'right'; c.fillText(price, 340, 160 + index * 70);
    });
    c.textAlign = 'center'; c.fillStyle = PUB_SHOP.green; c.font = `700 28px ${FONT}`; c.fillText('쿠팡 로켓배송', 192, 392);
  });
}

/** Hand-painted fascia above the stall front. */
export function stallFasciaArt(colours: StallColours) {
  return canvasTexture(1024, 192, c => {
    c.fillStyle = MARKET.canvas; c.fillRect(0, 0, 1024, 192);
    c.strokeStyle = colours.main; c.lineWidth = 10; c.strokeRect(12, 12, 1000, 168);
    c.lineWidth = 3; c.strokeRect(26, 26, 972, 140);
    c.fillStyle = colours.main; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = `800 82px Georgia, "Times New Roman", ${FONT}`; c.fillText('MATCHDAY MARKET', 512, 84, 900);
    c.fillStyle = MARKET.timberDark; c.font = `700 34px ${FONT}`;
    c.fillText('SCARVES · SHIRTS · CAPS   굿즈 가판대', 512, 146, 900);
  });
}

/** Where the A-board stands along the stall front (the stall's own x). */
export const BOARD_X = 1.2;

/** Chalk A-board by the counter. */
export function stallBoardArt() {
  return canvasTexture(320, 448, c => {
    c.fillStyle = MARKET.chalk; c.fillRect(0, 0, 320, 448);
    c.strokeStyle = '#d8d2c2'; c.lineWidth = 4; c.strokeRect(12, 12, 296, 424);
    c.fillStyle = '#f4f1ea'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = `700 44px Georgia, ${FONT}`; c.fillText('TODAY', 160, 62);
    c.font = `700 34px ${FONT}`;
    ['홈 유니폼', '응원 머플러', '엠블럼 볼캡'].forEach((line, index) => c.fillText(line, 160, 136 + index * 58, 270));
    c.fillStyle = '#ffd76a'; c.font = `800 34px ${FONT}`; c.fillText('로켓배송', 160, 330, 270);
    c.fillStyle = '#f4f1ea'; c.font = `700 26px ${FONT}`; c.fillText('내일 도착 · 쿠팡', 160, 376, 270);
    c.fillText('E 키 · 눌러서 구경', 160, 414, 270);
  });
}

/**
 * The stall in its own space: counter toward +z, 3.2 m wide, 2.4 m deep. A timber frame under
 * a pitched candy-striped canopy with a scalloped valance, bunting and festoon bulbs, a
 * cloth-skirted trestle table, scarves on the front rail and shirts on the back cloth. The
 * vendor stands at STALL_VENDOR (shared/plazaStalls.ts), 0.25 m right of centre behind the table.
 * `colours` are the home club's prop colours, so every ground gets its own stall.
 */
export function buildMarketStall(colours: StallColours) {
  const solid = geometryBatch(), glow = geometryBatch();
  const M = MARKET, { main, trim } = colours;
  const halfW = 1.5, halfD = 1.1, eave = 2.3, ridge = 3.0;
  // Frame: four posts, top rails and a back cloth.
  for (const x of [-halfW, halfW]) for (const z of [-halfD, halfD]) solid.box(x, eave / 2, z, 0.09, eave, 0.09, M.timber);
  for (const z of [-halfD, halfD]) solid.box(0, eave - 0.05, z, halfW * 2, 0.08, 0.08, M.timber);
  for (const x of [-halfW, halfW]) solid.box(x, eave - 0.05, 0, 0.08, 0.08, halfD * 2, M.timber);
  solid.box(0, 1.25, -halfD - 0.02, halfW * 2, 2.1, 0.03, M.canvas);
  for (const x of [-halfW - 0.02, halfW + 0.02]) solid.box(x, 0.62, -0.5, 0.03, 1.1, 1.2, M.canvas);
  // Pitched canopy in club and cream stripes, running down the slope.
  const over = 0.2, run = halfD + over, rise = ridge - eave + 0.12, slope = Math.hypot(run, rise), pitch = Math.atan2(rise, run);
  const stripes = 10, strip = (halfW * 2 + 0.3) / stripes;
  for (let index = 0; index < stripes; index++) {
    const x = -halfW - 0.15 + strip * (index + 0.5), colour = index % 2 ? M.canvas : main;
    for (const face of [1, -1]) solid.add(new BoxGeometry(strip, 0.04, slope), colour, x, ridge - rise / 2, face * run / 2, face * pitch);
  }
  solid.box(0, ridge + 0.02, 0, halfW * 2 + 0.34, 0.07, 0.1, M.timberDark);
  for (const x of [-halfW - 0.15, halfW + 0.15]) {
    const a = [x, ridge - rise, -run], b = [x, ridge - rise, run], c = [x, ridge, 0];
    solid.add(triangle(a, b, c), M.canvas, 0, 0, 0); solid.add(triangle(b, a, c), M.canvas, 0, 0, 0);
  }
  // Scalloped valance on the front and back eaves, with a row of festoon bulbs in front.
  const eaveY = ridge - rise;
  for (const face of [1, -1]) for (let index = 0; index < stripes; index++) {
    const x = -halfW - 0.15 + strip * (index + 0.5), colour = index % 2 ? main : M.canvas;
    solid.box(x, eaveY - 0.08, face * (run - 0.01), strip, 0.16, 0.03, colour);
    solid.cylinder(x, eaveY - 0.16, face * (run - 0.01), strip / 2, 0.03, colour, Math.PI / 2);
  }
  for (let index = 0; index < 9; index++) glow.add(new SphereGeometry(0.05, 6, 5), M.bulb, -1.4 + index * 0.35, eaveY - 0.4 - Math.sin(index / 8 * Math.PI) * 0.04, run + 0.06);
  // Bunting: a sagging line of pennants between two poles above the front corners.
  for (const x of [-halfW, halfW]) solid.box(x, eave + 0.75, halfD + 0.16, 0.05, 1.5, 0.05, M.timber);
  const flags = [main, M.canvas, M.mustard, trim === M.canvas ? M.union : trim, M.union];
  for (let index = 0; index < 13; index++) {
    const t = (index + 0.5) / 13, x = -halfW + t * halfW * 2, y = eave + 1.42 - Math.sin(t * Math.PI) * 0.34, z = halfD + 0.17;
    const a = [x - 0.1, y, z], b = [x + 0.1, y, z], c = [x, y - 0.26, z], colour = flags[index % flags.length];
    solid.add(triangle(a, c, b), colour, 0, 0, 0); solid.add(triangle(a, b, c), colour, 0, 0, 0);
  }
  // Trestle table with a cloth skirt and a club-colour runner.
  solid.box(0, 0.94, 0.62, 2.84, 0.06, 0.9, M.timber);
  solid.box(0, 0.5, 1.06, 2.86, 0.84, 0.03, M.cloth);
  for (const x of [-1.42, 1.42]) solid.box(x, 0.5, 0.62, 0.03, 0.84, 0.9, M.cloth);
  solid.box(0, 0.62, 1.08, 2.86, 0.14, 0.02, main);
  solid.box(0, 0.975, 0.62, 0.5, 0.012, 0.9, main);
  // On the table: folded scarves, caps on a riser, rolled flags in a crate, a tin of badges.
  for (let stack = 0; stack < 3; stack++) for (let layer = 0; layer < 3 - (stack % 2); layer++) {
    const x = -1.12 + stack * 0.36;
    solid.box(x, 1.0 + layer * 0.06, 0.74, 0.3, 0.055, 0.42, layer % 2 ? trim : main);
    solid.box(x, 1.0 + layer * 0.06, 0.955, 0.3, 0.056, 0.03, layer % 2 ? main : trim);
  }
  solid.box(0.72, 1.04, 0.5, 0.86, 0.14, 0.36, M.timberDark);
  for (let index = 0; index < 3; index++) {
    const x = 0.44 + index * 0.28, colour = index === 1 ? trim : main;
    solid.add(new SphereGeometry(0.115, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), colour, x, 1.11, 0.5);
    solid.box(x, 1.12, 0.63, 0.2, 0.02, 0.12, colour);
  }
  solid.box(1.12, 1.07, 0.86, 0.36, 0.2, 0.3, M.crate);
  for (const [dx, colour] of [[-0.09, main], [0.02, trim], [0.11, main]] as const) solid.cylinder(1.12 + dx, 1.3, 0.86, 0.035, 0.5, colour, 0.12, dx * 2);
  solid.cylinder(0.5, 1.0, 0.9, 0.11, 0.05, M.iron);
  for (const [dx, dz, colour] of [[-0.04, 0.02, main], [0.04, -0.03, M.mustard], [0, 0.05, trim]] as const) solid.cylinder(0.5 + dx, 1.03, 0.9 + dz, 0.028, 0.012, colour);
  // Scarves over the front rail, either side of the gap the vendor serves through.
  for (const [start, count] of [[-1.38, 4], [0.84, 4]] as const) for (let index = 0; index < count; index++) {
    const x = start + index * 0.18, base = index % 2 ? trim : main, band = index % 2 ? main : trim, drop = 0.78 - (index % 3) * 0.08;
    solid.box(x, eave - 0.1 - drop / 2, halfD + 0.02, 0.15, drop, 0.02, base);
    for (const t of [0.25, 0.55]) solid.box(x, eave - 0.1 - drop * t, halfD + 0.032, 0.15, 0.06, 0.01, band);
    solid.box(x, eave - 0.13 - drop, halfD + 0.02, 0.15, 0.05, 0.02, band);
  }
  // Shirts pinned to the back cloth: body, sleeves and a number bar.
  for (const [x, colour] of [[-0.92, main], [0, trim], [0.92, main]] as const) {
    const mark = colour === main ? trim : main;
    solid.box(x, 1.66, -halfD + 0.02, 0.5, 0.62, 0.03, colour);
    for (const s of [-1, 1]) solid.add(new BoxGeometry(0.24, 0.18, 0.03), colour, x + s * 0.32, 1.88, -halfD + 0.02, 0, 0, s * -0.5);
    solid.box(x, 1.99, -halfD + 0.035, 0.18, 0.05, 0.01, mark);
    solid.box(x, 1.62, -halfD + 0.04, 0.1, 0.24, 0.01, mark);
    solid.box(x, 2.08, -halfD + 0.02, 0.56, 0.025, 0.025, M.iron);
  }
  // Stock crates and the A-board at the front corner. The vendor is one of the square's people (CityNpcs).
  solid.box(-1.05, 0.2, -0.45, 0.6, 0.4, 0.45, M.crate);
  solid.box(-1.0, 0.56, -0.48, 0.5, 0.3, 0.4, '#a17a49');
  for (const lean of [1, -1]) solid.add(new BoxGeometry(0.52, 0.86, 0.03), M.timberDark, BOARD_X, 0.42, 1.3 + lean * 0.09, lean * -0.2);
  return { solid: solid.finish(), glow: glow.finish() };
}
