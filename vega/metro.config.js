const path = require('path');
const { getDefaultConfig, mergeConfig } = require('@react-native/metro-config');

const projectRoot = __dirname;
const repoRoot = path.resolve(projectRoot, '..');

/** Import names the shared app uses, mapped onto Vega ports or local shims. */
const fileAliases = {
  'expo-router': path.resolve(projectRoot, 'shims/expo-router.tsx'),
  'expo-keep-awake': path.resolve(projectRoot, 'shims/expo-keep-awake.ts'),
  'expo-haptics': path.resolve(projectRoot, 'shims/expo-haptics.ts'),
  'expo-file-system': path.resolve(projectRoot, 'shims/expo-file-system.ts'),
  'expo-image-manipulator': path.resolve(projectRoot, 'shims/expo-image-manipulator.ts'),
  'expo-status-bar': path.resolve(projectRoot, 'shims/expo-status-bar.tsx'),
  'expo-constants': path.resolve(projectRoot, 'shims/expo-constants.ts'),
  'expo-notifications': path.resolve(projectRoot, 'shims/expo-notifications.ts'),
  'expo-store-review': path.resolve(projectRoot, 'shims/expo-store-review.ts'),
  'expo-application': path.resolve(projectRoot, 'shims/expo-application.ts'),
  'expo-image-picker': path.resolve(projectRoot, 'shims/expo-image-picker.ts'),
  'expo-document-picker': path.resolve(projectRoot, 'shims/expo-document-picker.ts'),
  'react-native-tcp-socket': path.resolve(projectRoot, 'shims/react-native-tcp-socket.ts'),
  'react-native-reanimated': path.resolve(projectRoot, 'shims/react-native-reanimated.ts'),
  expo: path.resolve(projectRoot, 'shims/expo.ts'),
  // Upstream expo-modules-core reads react-native NativeModules at load, which is
  // a fatal bridgeless invariant on Vega OS 2.0.
  'expo-modules-core': path.resolve(projectRoot, 'shims/expo-modules-core.ts'),
  // Native AsyncStorage plus a document-file fallback so settings survive restart.
  '@react-native-async-storage/async-storage': path.resolve(projectRoot, 'shims/async-storage.ts'),
};

const packageAliases = {
  'react-native-svg': '@amazon-devices/react-native-svg',
  'react-native-safe-area-context': '@amazon-devices/react-native-safe-area-context',
  'expo-font': '@amazon-devices/expo-font',
  'expo-image': '@amazon-devices/expo-image',
  'expo-splash-screen': '@amazon-devices/expo-splash-screen',
  'expo-network': '@amazon-devices/expo-network',
  'expo-crypto': '@amazon-devices/expo-crypto',
};

const config = {
  projectRoot,
  watchFolders: [repoRoot],
  resolver: {
    nodeModulesPaths: [path.resolve(projectRoot, 'node_modules')],
    disableHierarchicalLookup: true,
    platforms: ['kepler', 'android', 'ios'],
    preferNativePlatform: true,
    extraNodeModules: {
      // Vega's runtime is the Kepler fork. Stock react-native 0.83 omits TV modules
      // that the Amazon Expo ports import, including registerGeneratedViewConfig.
      'react-native': path.resolve(projectRoot, 'node_modules/@amazon-devices/react-native-kepler'),
    },
    resolveRequest(context, moduleName, platform) {
      if (moduleName === '@' || moduleName.startsWith('@/')) {
        const rest = moduleName === '@' ? '' : moduleName.slice(2);
        return context.resolveRequest(context, path.join(repoRoot, rest), platform);
      }
      const file = fileAliases[moduleName];
      if (file) return { type: 'sourceFile', filePath: file };
      const port = packageAliases[moduleName];
      if (port) return context.resolveRequest(context, port, platform);
      if (moduleName === 'react-native' || moduleName.startsWith('react-native/')) {
        const rewritten = moduleName.replace(/^react-native/, '@amazon-devices/react-native-kepler');
        return context.resolveRequest(context, rewritten, platform);
      }
      return context.resolveRequest(context, moduleName, platform);
    },
  },
};

module.exports = mergeConfig(getDefaultConfig(projectRoot), config);
