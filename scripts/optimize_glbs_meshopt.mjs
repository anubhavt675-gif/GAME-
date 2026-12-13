import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(process.cwd());
const TARGET_DIRS = [
  'public/models/buildings',
  'public/models/garages',
  'public/models/warehouses',
  'public/models/props',
  'public/models/vegetation',
];

// Only optimize the 19 Poly Haven Sharma Yard GLB models (leave existing legacy terrain/road models untouched)
const TARGET_FILES = new Set([
  'rollershutter_door.glb',
  'korean_fire_extinguisher_01.glb',
  'rollershutter_window_01.glb',
  'exterior_aircon_unit.glb',
  'utility_box_01.glb',
  'planter_box_01.glb',
  'steel_frame_shelves_01.glb',
  'worn_metal_rack.glb',
  'hanging_industrial_lamp.glb',
  'modular_metal_gutter.glb',
  'hand_truck.glb',
  'barrel_01.glb',
  'barrel_02.glb',
  'old_tyre.glb',
  'cardboard_box_01.glb',
  'wooden_crate_01.glb',
  'security_light.glb',
  'security_camera_01.glb',
  'shrub_02.glb',
]);

const SIMPLIFY_FILES = new Set([
  'exterior_aircon_unit.glb',
  'cardboard_box_01.glb',
  'shrub_02.glb',
  'hand_truck.glb',
  'hanging_industrial_lamp.glb',
  'korean_fire_extinguisher_01.glb',
  'security_camera_01.glb',
  'planter_box_01.glb',
  'wooden_crate_01.glb',
  'security_light.glb',
]);

let totalBefore = 0;
let totalAfter = 0;
let count = 0;

for (const dir of TARGET_DIRS) {
  const absDir = path.join(ROOT, dir);
  if (!fs.existsSync(absDir)) continue;
  for (const file of fs.readdirSync(absDir).sort()) {
    if (!TARGET_FILES.has(file)) continue;
    const relIn = path.join(dir, file).replace(/\\/g, '/');
    const relTmp = path.join(dir, `${file}.opt.glb`).replace(/\\/g, '/');
    const inPath = path.join(absDir, file);
    const tmpPath = path.join(absDir, `${file}.opt.glb`);
    const beforeSize = fs.statSync(inPath).size;
    totalBefore += beforeSize;

    try {
      const cliArgs = [
        '--yes',
        '@gltf-transform/cli',
        'optimize',
        relIn,
        relTmp,
        '--compress',
        'meshopt',
        '--texture-compress',
        'false',
      ];
      if (SIMPLIFY_FILES.has(file)) {
        cliArgs.push('--simplify', '--simplify-ratio', '0.25', '--simplify-error', '0.005');
      }
      execFileSync('npx', cliArgs, { cwd: ROOT, stdio: 'pipe', timeout: 60000, shell: true });

      // Verify valid glTF magic bytes
      const fd = fs.openSync(tmpPath, 'r');
      const header = Buffer.alloc(4);
      fs.readSync(fd, header, 0, 4, 0);
      fs.closeSync(fd);
      if (header.toString('ascii') !== 'glTF') {
        throw new Error('Output missing glTF magic header');
      }

      const afterSize = fs.statSync(tmpPath).size;
      fs.renameSync(tmpPath, inPath);
      totalAfter += afterSize;
      count++;
      const deltaPct = (((afterSize - beforeSize) / beforeSize) * 100).toFixed(1);
      console.log(
        `  [MESHOPT] ${path.join(dir, file).replace(/\\/g, '/').padEnd(54)} ${(beforeSize / 1024).toFixed(1).padStart(7)} KB -> ${(afterSize / 1024).toFixed(1).padStart(7)} KB (${deltaPct}%)`,
      );
    } catch (err) {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
      totalAfter += beforeSize;
      console.error(`  [SKIP] ${file}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
}

const totalPct = totalBefore > 0 ? (((totalAfter - totalBefore) / totalBefore) * 100).toFixed(1) : '0.0';
console.log(
  `\nOptimized ${count} GLBs with glTF Transform + Meshopt: ${(totalBefore / 1024).toFixed(1)} KB -> ${(totalAfter / 1024).toFixed(1)} KB (${totalPct}%)`,
);
