const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');
const globals = require('globals');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*', 'node_modules/*', '.expo/*', 'web-build/*', 'vega/**', '**/*.kepler.ts', '**/*.kepler.tsx'],
  },
  {
    // Node entry points. Expo's flat config only declares browser globals, so
    // `__dirname` and `Buffer` are reported as undefined here.
    files: ['app.config.js', 'plugins/**', 'scripts/**'],
    languageOptions: {
      globals: globals.node,
    },
  },
]);
