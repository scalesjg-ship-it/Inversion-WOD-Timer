import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

function walkFiles(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) walkFiles(full, out);
    else out.push(full);
  }
  return out;
}

function runtimeExports(source) {
  const names = new Set();
  for (const match of source.matchAll(/^export\s+(?:async\s+)?(?:function|const|let|var|class)\s+([A-Za-z0-9_]+)/gm)) {
    names.add(match[1]);
  }
  for (const match of source.matchAll(/^export\s*\{([^}]+)\}/gm)) {
    for (const raw of match[1].split(',')) {
      const item = raw.trim();
      if (!item || item.startsWith('type ')) continue;
      const parts = item.split(/\s+as\s+/);
      names.add(parts[parts.length - 1].trim());
    }
  }
  return [...names].sort();
}

describe('platform-specific module export parity', () => {
  it('keeps every .kepler and .web override in sync with its base module exports', () => {
    const files = [...walkFiles(join(REPO_ROOT, 'src')), ...walkFiles(join(REPO_ROOT, 'app'))];
    const overrides = files.filter((f) => /\.(kepler|web)\.tsx?$/.test(f)).sort();
    expect(overrides.length).toBeGreaterThan(0);

    for (const overrideFile of overrides) {
      const baseFile = overrideFile.replace(/\.(kepler|web)(\.tsx?)$/, '$2');
      const baseExports = runtimeExports(readFileSync(baseFile, 'utf8'));
      const overrideExports = new Set(runtimeExports(readFileSync(overrideFile, 'utf8')));
      const missing = baseExports.filter((name) => !overrideExports.has(name));
      expect(missing, `${overrideFile} is missing exports from ${baseFile}`).toEqual([]);
    }
  });
});
