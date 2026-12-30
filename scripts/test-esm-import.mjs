#!/usr/bin/env node
/**
 * Smoke test for the ESM-only package: packs the tarball, installs it into a clean
 * project and imports 'uesp-eso-build-wrapper' via `import` (ESM) and via `require` from
 * CJS (require(esm), stable on Node >= 22.12 — the package engines field is >= 26),
 * initializing the engine and calculating a build.
 *
 * It is the real package-resolution + self-sufficiency test:
 *   - exports["."] → dist/lib/eso-engine/index.{js,d.ts} (ESM, via import.meta.dirname)
 *   - the vendor scripts (esoEditBuild.js, esobuilddata.js, esoskills.js) come from the
 *     installed package — if package path resolution fails, init throws.
 *   - the game-data artifact ships in the tarball: `initEsoEngineFromData()` works with
 *     no arguments and `loadInitData()` returns the full 204-stat artifact.
 *   - the JSON subpath export resolves from both ESM (import attribute) and CJS (require).
 *
 * USAGE: npm run test:esm   (run npm run build first)
 */
import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

if (!fs.existsSync(path.join(repoRoot, 'dist/lib/eso-engine/index.js'))) {
  console.error('[test-esm] missing build: dist/lib/eso-engine/index.js — run npm run build first');
  process.exit(1);
}

const esmSmokeSrc = `
import * as m from 'uesp-eso-build-wrapper';

// Self-sufficiency: the tarball carries the game data, so zero-arg init works.
m.initEsoEngineFromData();

const data = m.loadInitData();
const statCount = Object.keys(data.computedStats).length;
if (statCount !== 204) {
  console.error(\`[esm-smoke] loadInitData(): got \${statCount} computed stats, expected 204\`);
  process.exitCode = 1;
}
if (!data._meta?.gameVersion) {
  console.error('[esm-smoke] loadInitData(): missing _meta.gameVersion');
  process.exitCode = 1;
}

const { stats, setToggles } = m.calculateBuild({
  character: { race: 'High Elf', class: 'Sorcerer', level: 50, attributes: { health: 0, magicka: 64, stamina: 0 } },
});
if (!Array.isArray(setToggles) || setToggles.length !== 0) {
  console.error('[smoke] calculateBuild(): expected an empty setToggles array');
  process.exitCode = 1;
}

const expected = { Health: 16000, Magicka: 19104, Stamina: 12000 };
for (const [k, v] of Object.entries(expected)) {
  if (stats[k] !== v) {
    console.error(\`[esm-smoke] \${k}: got \${stats[k]}, expected \${v}\`);
    process.exitCode = 1;
  }
}
if (m.default !== m.calculateBuild) {
  console.error('[esm-smoke] default export !== calculateBuild');
  process.exitCode = 1;
}
for (const fn of ['listAvailableBuffs', 'listRacialPassives', 'debugBuild', 'loadInitData']) {
  if (typeof m[fn] !== 'function') {
    console.error(\`[esm-smoke] missing export: \${fn}\`);
    process.exitCode = 1;
  }
}

// JSON subpath export (ESM JSON modules require an import attribute).
const raw = await import('uesp-eso-build-wrapper/vendor/uesp-data/uesp-game-data.json', {
  with: { type: 'json' },
});
if (!raw.default.computedStats) {
  console.error('[esm-smoke] JSON subpath export did not resolve to the game data');
  process.exitCode = 1;
}

if (process.exitCode) process.exit();
console.log(\`[esm-smoke] ok — Health=\${stats.Health} Magicka=\${stats.Magicka} Stamina=\${stats.Stamina}, \${statCount} computed stats bundled\`);
`;

const cjsSmokeSrc = `
// require(esm): the package is ESM-only; on Node >= 22.12 require() of ESM is stable
// (the package engines field is >= 26). m receives the module namespace.
const m = require('uesp-eso-build-wrapper');

// loadInitData() reads the bundled artifact (proves the public export from CJS).
const data = m.loadInitData();
const statCount = Object.keys(data.computedStats).length;
if (statCount !== 204) {
  console.error(\`[cjs-smoke] loadInitData(): got \${statCount} computed stats, expected 204\`);
  process.exitCode = 1;
}
if (!data._meta?.gameVersion) {
  console.error('[cjs-smoke] loadInitData(): missing _meta.gameVersion');
  process.exitCode = 1;
}
// Zero-arg init loads the bundled artifact (the explicit-initData path stays
// covered by tests/init-engine-with.test.ts).
m.initEsoEngineFromData();

const { stats, setToggles } = m.calculateBuild({
  character: { race: 'High Elf', class: 'Sorcerer', level: 50, attributes: { health: 0, magicka: 64, stamina: 0 } },
});
if (!Array.isArray(setToggles) || setToggles.length !== 0) {
  console.error('[smoke] calculateBuild(): expected an empty setToggles array');
  process.exitCode = 1;
}

const expected = { Health: 16000, Magicka: 19104, Stamina: 12000 };
for (const [k, v] of Object.entries(expected)) {
  if (stats[k] !== v) {
    console.error(\`[cjs-smoke] \${k}: got \${stats[k]}, expected \${v}\`);
    process.exitCode = 1;
  }
}
if (m.default !== m.calculateBuild) {
  console.error('[cjs-smoke] default export !== calculateBuild');
  process.exitCode = 1;
}

// JSON subpath export resolves from CJS natively.
const raw = require('uesp-eso-build-wrapper/vendor/uesp-data/uesp-game-data.json');
if (!raw.computedStats) {
  console.error('[cjs-smoke] JSON subpath export did not resolve to the game data');
  process.exitCode = 1;
}

if (process.exitCode) process.exit();
console.log(\`[cjs-smoke] ok — Health=\${stats.Health} Magicka=\${stats.Magicka} Stamina=\${stats.Stamina}\`);
`;

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'uesp-esm-'));
try {
  const tarballName = execFileSync('npm', ['pack', '--silent', '--pack-destination', tmp], {
    cwd: repoRoot,
    encoding: 'utf-8',
  }).trim();
  const tarball = path.join(tmp, tarballName);

  // No runtime dependencies → offline install.
  execFileSync('npm', ['install', '--no-audit', '--no-fund', tarball], { cwd: tmp, stdio: 'inherit' });

  fs.writeFileSync(path.join(tmp, 'smoke.mjs'), esmSmokeSrc);
  execFileSync(process.execPath, [path.join(tmp, 'smoke.mjs')], { cwd: tmp, stdio: 'inherit' });

  fs.writeFileSync(path.join(tmp, 'smoke.cjs'), cjsSmokeSrc);
  execFileSync(process.execPath, [path.join(tmp, 'smoke.cjs')], { cwd: tmp, stdio: 'inherit' });
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
