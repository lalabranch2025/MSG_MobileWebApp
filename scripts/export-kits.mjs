/**
 * Writes shared/teamKits.ts as JSON for Blender scripts (assets/blender/avatars).
 *
 *   npm run export:kits        -> .cache/kits.json
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TEAM_KITS } from '../shared/teamKits.ts';

const file = resolve(dirname(fileURLToPath(import.meta.url)), '..', '.cache/kits.json');
await mkdir(dirname(file), { recursive: true });
await writeFile(file, JSON.stringify(TEAM_KITS, null, 2) + '\n', 'utf8');
console.log(`${Object.keys(TEAM_KITS).length} kits -> ${file}`);
