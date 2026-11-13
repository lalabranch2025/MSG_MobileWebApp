// Rebuild from the project root: node --import tsx scripts/build-stands.mjs
import { mkdir, writeFile } from 'node:fs/promises'
import { BoxGeometry, BufferAttribute, Color, ExtrudeGeometry, Group, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, Shape, Vector3 } from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js'
import { TUNNEL, CHEER_STANDS, CHEER_ZONE } from '../shared/movement.ts'

// GLTFExporter uses the browser's FileReader even when exporting geometry only.
globalThis.FileReader = class {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer()
    this.onloadend()
  }
}

const model = new Group()
model.name = 'North_End'
const matte = new MeshStandardMaterial({ vertexColors: true, roughness: 0.87 })
const luminous = new MeshBasicMaterial({ vertexColors: true })
const dark = '#203a3b', marine = '#174647', jade = '#14765e'
const orange = '#f18649', white = '#f8ebc8', steel = '#789297'
const xCenter = TUNNEL.x
const front = TUNNEL.frontZ, rear = TUNNEL.backZ, length = rear - front
const middle = (front + rear) / 2, half = TUNNEL.width / 2, wall = TUNNEL.wall

// Authored in metres, with the floor under the tunnel opening as the vertical datum.
// Batch static parts by architectural element so the GLB remains editable in Blender.
let parts = []
function add(geometry, x, y, z, color, rx = 0, ry = 0, rz = 0) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry
  g.deleteAttribute('uv')
  g.rotateX(rx).rotateY(ry).rotateZ(rz).translate(x, y, z)
  const tint = new Color(color)
  const colors = new Uint8Array(g.getAttribute('position').count * 3)
  for (let i = 0; i < colors.length; i += 3) {
    colors[i] = Math.round(tint.r * 255)
    colors[i + 1] = Math.round(tint.g * 255)
    colors[i + 2] = Math.round(tint.b * 255)
  }
  g.setAttribute('color', new BufferAttribute(colors, 3, true))
  parts.push(g)
}
function box(x, y, z, w, h, d, color, rx, ry, rz) {
  add(new BoxGeometry(w, h, d), x, y, z, color, rx, ry, rz)
}
function bar(a, b, width, height, color) {
  const start = new Vector3(...a), end = new Vector3(...b)
  const direction = end.clone().sub(start)
  const beam = new BoxGeometry(width, height, direction.length())
  beam.lookAt(direction.normalize())
  const center = start.add(end).multiplyScalar(0.5)
  add(beam, center.x, center.y, center.z, color)
}
function finish(name, material = matte) {
  const mesh = new Mesh(mergeGeometries(parts), material)
  mesh.name = name
  model.add(mesh)
  for (const geometry of parts) geometry.dispose()
  parts = []
}

// The protruding end shares the existing island's layered sandstone foundation.
box(0, -0.55, middle, 2 * half + 0.2, 0.76, length + 0.24, '#ba9877')
box(0, -0.13, middle, 2 * half + 0.28, 0.12, length + 0.28, '#dbbf95')
box(0, 0.01, middle, 2 * half + 0.18, 0.16, length + 0.18, '#607377')
const bays = 5, pitch = length / bays
for (let i = 0; i < bays; i++) {
  box(0, 0.09, front + pitch * (i + 0.5), 2 * half - 0.1, 0.056, pitch - 0.018,
    i % 2 ? '#698783' : '#71908a')
}
for (const side of [-1, 1]) {
  box(side * (half - wall / 2), 2.23, middle, wall, 4.38, length, '#bac5b8')
  box(side * (half - wall * 0.14), 0.42, middle, wall * 0.42, 0.71, length, marine)
  box(side * (half + 0.017), 1.05, middle, 0.06, 0.17, length, jade)
  box(side * (half + 0.019), 1.19, middle, 0.065, 0.055, length, orange)
}
box(0, TUNNEL.ceiling + 0.27, middle, 2 * half + 0.15, 0.27, length + 0.12, '#617774')
box(0, TUNNEL.ceiling + 0.42, middle, 2 * half + 0.32, 0.11, length + 0.26, '#ccd1b9')
for (let i = 0; i <= bays * 2; i++) {
  box(0, TUNNEL.ceiling + 0.49, front + length * i / (bays * 2), 2 * half + 0.25, 0.05, 0.055, '#9cae9e')
}
finish('TunnelShell')

for (const side of [-1, 1]) {
  const inner = half - wall
  for (let i = 0; i < bays; i++) {
    const z = front + pitch * (i + 0.5)
    box(side * inner, 2.17, z, 0.035, 4.08, pitch - 0.047, i % 2 ? '#29615c' : '#245653')
    box(side * (inner - 0.027), 0.68, z, 0.031, 1.02, pitch - 0.07, '#354f50')
    box(side * (inner - 0.035), 1.4, z, 0.037, 0.21, pitch - 0.075, jade)
    for (let slash = 0; slash < 3; slash++) {
      box(side * (inner - 0.046), 2.48, z + slash * 0.23 - 0.23,
        0.034, 0.94, 0.11, slash === 0 ? orange : '#5aa28e', -0.46)
    }
    box(side * (inner - 0.05), 0.29, z, 0.08, 0.12, pitch - 0.16, dark)
  }
  box(side * (inner - 0.06), 1.18, middle, 0.085, 0.052, length, white)
  box(side * (inner - 0.18), 0.12, middle, 0.08, 0.009, length, orange)
  box(side * 0.92, 0.122, middle, 0.046, 0.009, length - 0.08, '#dbe5c8')
}
for (let i = 0; i <= bays; i++) {
  const z = front + i * pitch
  for (const side of [-1, 1]) {
    const leg = side * (half - wall - 0.052)
    box(leg, 2.16, z, 0.13, 4.19, 0.15, dark)
    bar([leg, 3.74, z], [leg - side * 0.44, 4.27, z], 0.13, 0.19, '#54736e')
  }
  box(0, TUNNEL.ceiling + 0.065, z, 2 * half - 0.32, 0.13, 0.16, dark)
  if (i < bays) {
    for (const side of [-1, 1]) {
      box(side * 0.10, 0.122, z + pitch / 2, 0.065, 0.009, 0.32, '#e5e9cd', 0, side * 0.70)
    }
  }
}
finish('TunnelLining')

for (let i = 0; i < bays; i++) {
  const z = front + pitch * (i + 0.5)
  for (const side of [-1, 1]) {
    box(side * (half - wall - 0.055), 0.5, z, 0.09, 0.045, 0.78, '#ffe6ac')
    box(side * 2.14, TUNNEL.ceiling + 0.12, z, 0.09, 0.046, pitch - 0.16, '#fff3c9')
  }
  box(0, TUNNEL.ceiling + 0.12, z, 1.18, 0.049, 0.17, '#fff4db')
}
finish('TunnelLights', luminous)

for (const z of [front, rear]) {
  box(0, 4.44, z, 2 * half + 0.11, 0.45, 0.27, marine)
  box(0, 4.228, z, 2 * half + 0.1, 0.04, 0.28, orange)
  for (const side of [-1, 1]) {
    box(side * (half - 0.11), 2.10, z, 0.25, 4.02, 0.28, jade)
    box(side * (half - 0.11), 0.44, z, 0.26, 0.16, 0.29, orange)
    box(side * (half - 0.11), 0.59, z, 0.26, 0.043, 0.29, white)
  }
}
finish('GateFascias')

// The fan apron has a flush anti-slip surface and two unblocked cheer positions.
const bayZ = CHEER_ZONE.z
box(0, 0.103, 1.29, 4.60, 0.036, 6.18, '#527977')
for (const side of [-1, 1]) {
  box(side * 2.23, 0.126, 1.3, 0.09, 0.008, 6.17, '#eaa266')
  box(side * 2.11, 0.126, 1.3, 0.045, 0.008, 6.17, white)
  const x = side * 0.85
  for (const dx of [-0.43, 0.43]) {
    for (const dz of [-0.37, 0.37]) {
      box(x + dx, 0.126, bayZ + dz, 0.045, 0.008, 0.22, white)
      box(x + dx - Math.sign(dx) * 0.06, 0.126, bayZ + dz + Math.sign(dz) * 0.085,
        0.16, 0.008, 0.045, white)
    }
  }
}
for (const z of [1.89, 2.25]) {
  for (const side of [-1, 1]) {
    box(side * 0.18, 0.126, z, 0.09, 0.007, 0.53, white, 0, side * 0.75)
  }
}
finish('ConcourseApron')

function seatBack(x, y, z, tint) {
  // A bucket seat's recognizable flared shoulder and cut-through carry handle.
  const outline = new Shape()
  outline.moveTo(-0.19, 0)
  outline.lineTo(-0.24, 0.27)
  outline.quadraticCurveTo(-0.25, 0.37, -0.13, 0.38)
  outline.lineTo(0.13, 0.38)
  outline.quadraticCurveTo(0.25, 0.37, 0.24, 0.27)
  outline.lineTo(0.19, 0)
  outline.closePath()
  const slot = new Shape()
  slot.moveTo(-0.076, 0.266)
  slot.lineTo(0.076, 0.266)
  slot.lineTo(0.076, 0.304)
  slot.lineTo(-0.076, 0.304)
  slot.closePath()
  outline.holes.push(slot)
  const molding = new ExtrudeGeometry(outline, { depth: 0.075, bevelEnabled: false, curveSegments: 3 })
  add(molding, x, y, z, tint, 0.09)
}
for (const [index, stand] of CHEER_STANDS.entries()) {
  const x = stand.x - xCenter, d = stand.depth / 3, frontZ = stand.z - stand.depth / 2
  for (let i = 0; i < 3; i++) {
    const top = 0.29 + i * 0.28, z = frontZ + d * (i + 0.5)
    box(x, (0.10 + top) / 2, z, stand.width, top - 0.10, d, '#b8c4b4')
    box(x, top - 0.07, z - d * 0.48, stand.width, 0.09, 0.04, '#698785')
    box(x, top + 0.012, z - d * 0.45, stand.width, 0.022, 0.058, white)
    for (let j = -1; j <= 1; j++) {
      const sx = x + j * 0.55
      const color = index === 0 ? (j === i - 1 ? '#65baa1' : '#21866b') : (j === 1 - i ? '#ffb475' : '#e78052')
      box(sx, top + 0.13, z, 0.15, 0.24, 0.22, dark)
      box(sx, top + 0.27, z, 0.44, 0.10, 0.44, color, -0.035)
      seatBack(sx, top + 0.28, z + 0.135, color)
    }
  }
  const rearZ = stand.z + stand.depth / 2 - 0.06
  for (const side of [-1, 1]) {
    const edge = x + side * (stand.width / 2 - 0.04)
    bar([edge, 0.62, frontZ + 0.1], [edge, 1.41, rearZ], 0.046, 0.052, steel)
    for (const [z, h] of [[frontZ + 0.12, 0.62], [rearZ, 1.41]]) box(edge, h / 2, z, 0.046, h, 0.046, steel)
  }
  box(x, 1.41, rearZ, stand.width, 0.065, 0.07, steel)
  box(x, 1.13, rearZ, stand.width - 0.12, 0.41, 0.075, index === 0 ? jade : orange)
}
finish('NorthTerraces')

const destination = new URL('../client/public/models/north-end.glb', import.meta.url)
await mkdir(new URL('.', destination), { recursive: true })
const glb = await new GLTFExporter().parseAsync(model, { binary: true })
await writeFile(destination, new Uint8Array(glb))
console.log('North End GLB:', glb.byteLength, 'bytes,', model.children.length, 'meshes')
