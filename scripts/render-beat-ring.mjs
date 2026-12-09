import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';

const require = createRequire(import.meta.url);
const esbuild = require('esbuild');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const extensions = ['.web.tsx', '.web.ts', '.web.jsx', '.web.js', '.tsx', '.ts', '.jsx', '.js'];

function resolveWithExtension(base) {
  const webFirst = extensions.filter((ext) => ext.includes('.web.'));
  const rest = extensions.filter((ext) => !ext.includes('.web.'));
  for (const ext of [...webFirst, ...rest]) {
    const candidate = base + ext;
    if (existsSync(candidate)) return candidate;
    const indexed = path.join(base, `index${ext}`);
    if (existsSync(indexed)) return indexed;
  }
  return null;
}

const stubCore = path.join(root, 'scripts/stub-expo-modules-core.ts');
const stubRouter = path.join(root, 'scripts/stub-expo-router.tsx');
const stubNative = path.join(root, 'scripts/stub-native-extras.ts');
const stubConstants = path.join(root, 'scripts/stub-expo-constants.ts');

const rnWeb = {
  name: 'rn-web',
  setup(build) {
    build.onResolve({ filter: /^expo-modules-core$/ }, () => ({ path: stubCore }));
    build.onResolve({ filter: /^expo$/ }, () => ({ path: stubCore }));
    build.onResolve({ filter: /^expo-router$/ }, () => ({ path: stubRouter }));
    build.onResolve({ filter: /^expo-constants$/ }, () => ({ path: stubConstants }));
    build.onResolve({ filter: /^expo-file-system$/ }, () => ({ path: path.join(root, 'scripts/stub-file-system.ts') }));
    build.onResolve({ filter: /^expo-image$/ }, () => ({ path: path.join(root, 'scripts/stub-expo-image.tsx') }));
    build.onResolve({ filter: /^expo-image-manipulator$/ }, () => ({ path: path.join(root, 'scripts/stub-image-manipulator.ts') }));
    build.onResolve({ filter: /^expo-image-picker$/ }, () => ({ path: path.join(root, 'scripts/stub-image-picker.ts') }));
    build.onResolve({ filter: /^expo-document-picker$/ }, () => ({ path: path.join(root, 'scripts/stub-document-picker.ts') }));
    build.onResolve({ filter: /^expo-audio$|^expo-haptics$|^expo-keep-awake$|^expo-notifications$|^expo-network$/ }, () => ({
      path: stubNative,
    }));
    build.onResolve({ filter: /^react-native-tcp-socket$/ }, () => ({ path: stubNative }));
    build.onResolve({ filter: /^@react-native\/assets-registry\/registry$/ }, () => ({
      path: path.join(root, 'scripts/stub-asset-registry.ts'),
    }));
    build.onResolve({ filter: /^react-native$/ }, () => ({ path: require.resolve('react-native-web') }));
    build.onResolve({ filter: /^@\// }, (args) => {
      const resolved = resolveWithExtension(path.join(root, args.path.slice(2)));
      if (!resolved) return { errors: [{ text: `Cannot resolve ${args.path}` }] };
      return { path: resolved };
    });
    build.onResolve({ filter: /^\./ }, (args) => {
      if (!args.importer) return null;
      const resolved = resolveWithExtension(path.resolve(path.dirname(args.importer), args.path));
      if (!resolved) return null;
      const inSvg = resolved.includes(`${path.sep}react-native-svg${path.sep}`) || args.importer.includes(`${path.sep}react-native-svg${path.sep}`);
      const inSafeArea =
        resolved.includes(`${path.sep}react-native-safe-area-context${path.sep}`) ||
        args.importer.includes(`${path.sep}react-native-safe-area-context${path.sep}`);
      const inApp =
        args.importer.startsWith(path.join(root, 'src') + path.sep) ||
        args.importer.startsWith(path.join(root, 'app') + path.sep) ||
        args.importer.startsWith(path.join(root, 'scripts') + path.sep);
      if (inSvg || inSafeArea || inApp) return { path: resolved };
      return null;
    });
  },
};

await writeFile(
  stubConstants,
  "const constants = { expoConfig: { extra: {} } };\nexport default constants;\n",
);

const outfile = '/tmp/beat-ring-bundle.js';
await esbuild.build({
  absWorkingDir: root,
  entryPoints: [path.join(root, 'scripts/beat-ring-entry.tsx')],
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: 'es2020',
  outfile,
  jsx: 'automatic',
  plugins: [rnWeb],
  define: {
    'process.env.NODE_ENV': '"development"',
    __DEV__: 'true',
  },
  loader: { '.ttf': 'empty', '.png': 'dataurl', '.wav': 'empty', '.jpg': 'empty' },
});

const frames = [
  { scene: 'clock', style: 'pulse', tv: true, os: 'ios', width: 1920, height: 1080, file: 'appletv-beat-pulse-ring.png' },
  { scene: 'clock', style: 'equalizer', tv: true, os: 'ios', width: 1920, height: 1080, file: 'appletv-beat-equalizer.png' },
  { scene: 'clock', style: 'glow', tv: true, os: 'ios', width: 1920, height: 1080, file: 'appletv-beat-glow.png' },
  { scene: 'settings', style: 'pulse', tv: true, os: 'ios', width: 1920, height: 1080, file: 'appletv-beat-settings.png' },
  { scene: 'clock', style: 'pulse', tv: false, os: 'ios', width: 390, height: 844, file: 'iphone-beat-pulse-ring.png' },
  { scene: 'clock', style: 'equalizer', tv: false, os: 'ios', width: 390, height: 844, file: 'iphone-beat-equalizer.png' },
  { scene: 'clock', style: 'glow', tv: false, os: 'ios', width: 390, height: 844, file: 'iphone-beat-glow.png' },
  { scene: 'settings', style: 'pulse', tv: false, os: 'ios', width: 390, height: 844, file: 'iphone-beat-settings.png' },
];

const outDir = '/opt/cursor/artifacts';
await mkdir(outDir, { recursive: true });

function prefs(style) {
  return JSON.stringify({
    voiceCountdown: false,
    beatRing: true,
    beatRingStyle: style,
    beatRingSensitivity: 62,
    beatRingBpm: 120,
  });
}

function pageFor(frame) {
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<style>
  @font-face { font-family: Oswald; src: url(/assets/fonts/Oswald-Bold.ttf); font-weight: 700; }
  @font-face { font-family: OswaldMedium; src: url(/assets/fonts/Oswald-Medium.ttf); font-weight: 500; }
  html, body, #root { margin: 0; width: ${frame.width}px; height: ${frame.height}px; background: #07080A; overflow: hidden; }
</style>
</head>
<body>
<div id="root"></div>
<script>
globalThis.global = globalThis;
globalThis.process = globalThis.process || { env: { NODE_ENV: 'development' } };
localStorage.setItem('americana.preferences.v1', ${JSON.stringify(prefs(frame.style))});
globalThis.__BEAT_TV__ = ${frame.tv ? 'true' : 'false'};
globalThis.__BEAT_OS__ = ${JSON.stringify(frame.os)};
globalThis.__BEAT_SCENE__ = ${JSON.stringify(frame.scene)};
globalThis.__BEAT_STYLE__ = ${JSON.stringify(frame.style)};
globalThis.__TV_SETTINGS_CATEGORY__ = 'display';
globalThis.__BEAT_FRAME__ = { width: ${frame.width}, height: ${frame.height} };
</script>
<script src="/bundle.js"></script>
</body>
</html>`;
}

const server = createServer(async (req, res) => {
  const url = req.url ?? '/';
  if (url.startsWith('/index.html')) {
    const params = new URL(url, 'http://127.0.0.1').searchParams;
    const frame = frames.find((item) => item.file === params.get('file')) ?? frames[0];
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end(pageFor(frame));
    return;
  }
  if (url === '/bundle.js') {
    res.writeHead(200, { 'Content-Type': 'text/javascript' });
    res.end(await readFile(outfile));
    return;
  }
  const file = path.join(root, decodeURIComponent(url.split('?')[0]));
  if (!file.startsWith(root) || !existsSync(file)) {
    res.writeHead(404);
    res.end('missing');
    return;
  }
  const body = await readFile(file);
  const type = file.endsWith('.ttf') ? 'font/ttf' : 'application/octet-stream';
  res.writeHead(200, { 'Content-Type': type });
  res.end(body);
});

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const address = server.address();
if (!address || typeof address === 'string') throw new Error('no port');
const port = address.port;

function shoot(frame) {
  const shot = path.join(outDir, frame.file);
  const url = `http://127.0.0.1:${port}/index.html?file=${encodeURIComponent(frame.file)}`;
  return new Promise((resolve, reject) => {
    const chrome = spawn(
      '/usr/bin/google-chrome-stable',
      [
        '--headless=new',
        '--disable-gpu',
        '--no-sandbox',
        '--hide-scrollbars',
        '--virtual-time-budget=6000',
        `--window-size=${frame.width},${frame.height}`,
        `--screenshot=${shot}`,
        url,
      ],
      { stdio: 'inherit' },
    );
    chrome.on('error', reject);
    chrome.on('exit', (code) => (code === 0 ? resolve(shot) : reject(new Error(`chrome ${code} ${frame.file}`))));
  });
}

for (const frame of frames) {
  const shot = await shoot(frame);
  console.log('wrote', shot);
}
server.close();
