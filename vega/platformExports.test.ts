import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const REPO_ROOT = resolve(__dirname, '..');

function walkFiles(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) walkFiles(full, out);
    else out.push(full);
  }
  return out;
}

function runtimeExports(source: string): string[] {
  const names = new Set<string>();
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

describe('Vega platform module export parity', () => {
  it('exports every runtime symbol from each base file in its .kepler counterpart', () => {
    const files = [...walkFiles(join(REPO_ROOT, 'src')), ...walkFiles(join(REPO_ROOT, 'app'))];
    const keplerFiles = files.filter((f) => /\.kepler\.tsx?$/.test(f)).sort();
    expect(keplerFiles.length).toBeGreaterThan(0);

    for (const keplerFile of keplerFiles) {
      const baseFile = keplerFile.replace(/\.kepler(\.tsx?)$/, '$1');
      const baseExports = runtimeExports(readFileSync(baseFile, 'utf8'));
      const keplerExports = new Set(runtimeExports(readFileSync(keplerFile, 'utf8')));
      const missing = baseExports.filter((name) => !keplerExports.has(name));
      expect(missing, `${keplerFile} is missing exports from ${baseFile}`).toEqual([]);
    }
  });
});
