import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

const FLAG = 'EXPO_PUBLIC_CI_SILENT_CUES';

describe('simulator CI silence workflows', () => {
  it('sets the silence flag only on the iPhone and Apple TV simulator jobs', () => {
    const workflowDir = resolve(process.cwd(), '.github/workflows');
    const silentJobs = [];
    for (const name of readdirSync(workflowDir)) {
      if (!name.endsWith('.yml') && !name.endsWith('.yaml')) continue;
      const source = readFileSync(resolve(workflowDir, name), 'utf8');
      if (source.includes(FLAG)) silentJobs.push(name);
    }
    expect(silentJobs.sort()).toEqual(['appletv-simulator.yml', 'iphone-simulator-smoke.yml']);

    const eas = readFileSync(resolve(process.cwd(), 'eas.json'), 'utf8');
    expect(eas).not.toContain(FLAG);

    for (const name of ['iphone-signed-testflight.yml', 'appletv-signed-testflight.yml']) {
      const source = readFileSync(resolve(workflowDir, name), 'utf8');
      expect(source).not.toContain(FLAG);
    }
  });
});
