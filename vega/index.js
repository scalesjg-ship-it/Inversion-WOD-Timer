import './src/forceTelevision';
import { ensureVegaRelayRuntime } from './src/relayRuntime';
import { AppRegistry } from 'react-native';

ensureVegaRelayRuntime();

import { name as appName } from './app.json';
import App from './src/App';

AppRegistry.registerComponent(appName, () => App);
