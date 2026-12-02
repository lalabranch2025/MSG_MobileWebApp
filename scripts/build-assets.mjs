/**
 * Builds the Blender-authored models listed in assets/blender/assets.json.
 *
 *   npm run build:assets                 build every asset
 *   npm run build:assets -- seat         build one asset
 *   npm run build:assets -- --check      rebuild in .cache and fail if a committed GLB differs
 *
 * Blender runs headless (BLENDER_PATH or `blender` on PATH). The raw export is
 * meshopt-compressed losslessly, checked against the asset's budget, and written to
 * client/public/models. Committed GLBs are the runtime source; Blender is only needed
 * to change them. See docs/ASSET-PIPELINE.md.
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const registry = JSON.parse(await readFile(resolve(root, 'assets/blender/assets.json'), 'utf8'));
const args = process.argv.slice(2);
const check = args.includes('--check');
const names = args.filter(arg => !arg.startsWith('--'));
for (const name of names) if (!registry[name]) throw new Error(`Unknown asset "${name}". Known: ${Object.keys(registry).join(', ')}`);
const selected = names.length ? names : Object.keys(registry);

const blender = process.env.BLENDER_PATH || 'blender';
const version = spawnSync(blender, ['--version'], { encoding: 'utf8' });
if (version.status !== 0) {
  throw new Error(`Blender not found (${blender}). Set BLENDER_PATH in .env, e.g. BLENDER_PATH=C:/Program Files/Blender Foundation/Blender 4.2/blender.exe`);
}
const blenderVersion = version.stdout.split('\n')[0].trim();

await MeshoptEncoder.ready;
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });

function triangles(document) {
  let count = 0;
  for (const mesh of document.getRoot().listMeshes()) for (const primitive of mesh.listPrimitives()) {
    if (primitive.getMode() !== 4) throw new Error(`${mesh.getName()}: only triangle lists are supported`);
    count += (primitive.getIndices()?.getCount() ?? primitive.getAttribute('POSITION').getCount()) / 3;
  }
  return count;
}

let failed = false;
const rows = [];
for (const name of selected) {
  const asset = registry[name];
  const work = resolve(root, '.cache/assets', name);
  await mkdir(work, { recursive: true });
  const raw = resolve(work, 'raw.glb'), report = resolve(work, 'report.json');
  const run = spawnSync(blender, ['--background', '--factory-startup', '--python-exit-code', '1',
    '--python', resolve(root, 'assets/blender', asset.script), '--', '--out', raw, '--report', report],
  { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
  if (run.status !== 0) {
    console.error(run.stdout.slice(-2000), run.stderr.slice(-2000));
    throw new Error(`${name}: Blender script failed (exit ${run.status})`);
  }

  const document = await io.read(raw);
  // Name the tool chain, not the build time, so identical sources give identical bytes.
  document.getRoot().getAsset().generator = `SportVerse build-assets (${blenderVersion}, glTF Transform)`;
  document.createExtension(EXTMeshoptCompression).setRequired(true)
    .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  const bytes = await io.writeBinary(document);

  const problems = [];
  const meshNames = document.getRoot().listMeshes().map(mesh => mesh.getName());
  for (const wanted of asset.meshes) if (!meshNames.includes(wanted)) problems.push(`missing mesh ${wanted}`);
  const count = triangles(document);
  if (count > asset.maxTriangles) problems.push(`${count} triangles > budget ${asset.maxTriangles}`);
  if (bytes.byteLength > asset.maxBytes) problems.push(`${bytes.byteLength} bytes > budget ${asset.maxBytes}`);

  const output = resolve(root, asset.output);
  const hash = createHash('sha256').update(bytes).digest('hex').slice(0, 12);
  let status = 'written';
  if (check) {
    const committed = await readFile(output).catch(() => null);
    status = committed && Buffer.compare(committed, Buffer.from(bytes)) === 0 ? 'up to date' : 'STALE';
    if (status === 'STALE') problems.push(`${asset.output} differs from a fresh build; run npm run build:assets`);
  } else if (!problems.length) {
    await mkdir(dirname(output), { recursive: true });
    await writeFile(output, bytes);
  } else status = 'not written';
  if (problems.length) failed = true;
  rows.push({ asset: name, triangles: `${count}/${asset.maxTriangles}`, bytes: `${bytes.byteLength}/${asset.maxBytes}`,
    sha256: hash, status, problems: problems.join('; ') });
}
console.log(blenderVersion);
console.table(rows);
if (failed) process.exit(1);
