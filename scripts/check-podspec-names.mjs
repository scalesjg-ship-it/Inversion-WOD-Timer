import { readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..');

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === '.git') continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, out);
    else if (name.endsWith('.podspec')) out.push(path);
  }
  return out;
}

/**
 * Expo autolinking names each pod after the podspec filename.
 * CocoaPods then requires s.name to be that same string.
 * A mismatch fails `pod install` for iOS, tvOS, and the iPhone project
 * that embeds the watch, before any target compiles.
 */
export function podspecNameMismatches(files) {
  const problems = [];
  for (const file of files) {
    const expected = basename(file, '.podspec');
    const text = readFileSync(file, 'utf8');
    const match = text.match(/^\s*s\.name\s*=\s*['"]([^'"]+)['"]/m);
    if (!match) {
      problems.push(`${file}: no s.name assignment`);
      continue;
    }
    if (match[1] !== expected) {
      problems.push(`${file}: s.name is ${match[1]}, expected ${expected}`);
    }
  }
  return problems;
}

const files = walk(join(root, 'modules'));
const problems = podspecNameMismatches(files);
if (problems.length > 0) {
  for (const problem of problems) console.error(problem);
  process.exit(1);
}
if (files.length === 0) {
  console.error('no podspecs found under modules/');
  process.exit(1);
}
console.log(`podspec names match filenames (${files.length})`);
