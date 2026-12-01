#!/usr/bin/env node
/**
 * Advances the patch version in app/package.json and prints the new version.
 *
 * The auto-release workflow runs this after every push to main (unless the commit says
 * `[skip release]`), then commits, tags and builds. Keeping the bump here, rather than in a
 * YAML string, means the same code can be run and checked locally:
 *
 *   node scripts/bump-version.mjs            # 2.0.0 → 2.0.1
 *   node scripts/bump-version.mjs --part minor
 *
 * Refuses anything that is not a plain x.y.z version so a tag can never be malformed.
 */
import { readFileSync, writeFileSync } from 'node:fs';

const PARTS = ['major', 'minor', 'patch'];
const VERSION_PATTERN = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

function fail(message) {
  process.stderr.write(`bump-version: ${message}\n`);
  process.exit(1);
}

const args = process.argv.slice(2);
let part = 'patch';
for (let i = 0; i < args.length; i += 1) {
  const arg = args[i];
  if (arg === '--part') {
    part = args[i + 1] ?? '';
    i += 1;
  } else if (arg.startsWith('--part=')) {
    part = arg.slice('--part='.length);
  } else {
    fail(`unknown argument ${JSON.stringify(arg)} (usage: bump-version.mjs [--part ${PARTS.join('|')}])`);
  }
}
if (!PARTS.includes(part)) fail(`--part must be one of ${PARTS.join(', ')}, not ${JSON.stringify(part)}`);

const file = new URL('../app/package.json', import.meta.url);
let pkg;
try {
  pkg = JSON.parse(readFileSync(file, 'utf8'));
} catch (error) {
  fail(`could not read app/package.json: ${error instanceof Error ? error.message : String(error)}`);
}
if (typeof pkg.version !== 'string' || !VERSION_PATTERN.test(pkg.version)) {
  fail(`app/package.json has version ${JSON.stringify(pkg.version)}; expected x.y.z`);
}

const [major, minor, patch] = pkg.version.split('.').map(Number);
const next =
  part === 'major'
    ? `${major + 1}.0.0`
    : part === 'minor'
      ? `${major}.${minor + 1}.0`
      : `${major}.${minor}.${patch + 1}`;

pkg.version = next;
writeFileSync(file, `${JSON.stringify(pkg, null, 2)}\n`);
process.stdout.write(`${next}\n`);
