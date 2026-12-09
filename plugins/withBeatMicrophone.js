const { withAndroidManifest, withInfoPlist } = require('expo/config-plugins');

const RECORD_AUDIO = 'android.permission.RECORD_AUDIO';
const MICROPHONE_FEATURE = 'android.hardware.microphone';

const MICROPHONE_USAGE =
  'Anthem Gym Timer uses the microphone to hear the beat of music playing in the gym so the clock can pulse in time. Audio is not recorded or saved.';

/**
 * Beat ring listens only after the switch is turned on.
 * Phones and Apple TV need a microphone purpose string and, on Android, RECORD_AUDIO.
 * RECORD_AUDIO implies a required microphone feature, which would hide the Play
 * bundle from Android TV. The feature is optional.
 * Fire TV must not request RECORD_AUDIO. Set EXPO_FIRE_TV=1 on that profile.
 */
function ensureMicrophoneUsage(infoPlist) {
  if (!infoPlist.NSMicrophoneUsageDescription) {
    infoPlist.NSMicrophoneUsageDescription = MICROPHONE_USAGE;
  }
  return infoPlist;
}

function permissionList(manifest) {
  if (!Array.isArray(manifest['uses-permission'])) manifest['uses-permission'] = [];
  return manifest['uses-permission'];
}

function featureList(manifest) {
  if (!Array.isArray(manifest['uses-feature'])) manifest['uses-feature'] = [];
  return manifest['uses-feature'];
}

function applyBeatMicrophoneManifest(androidManifest, fireTv) {
  const manifest = androidManifest?.manifest;
  if (!manifest) return androidManifest;
  const permissions = permissionList(manifest).filter((item) => item?.$?.['android:name'] !== RECORD_AUDIO);
  if (!fireTv) permissions.push({ $: { 'android:name': RECORD_AUDIO } });
  manifest['uses-permission'] = permissions;

  const features = featureList(manifest);
  let found = false;
  for (const item of features) {
    if (item?.$?.['android:name'] !== MICROPHONE_FEATURE) continue;
    item.$['android:required'] = 'false';
    found = true;
  }
  if (!found && !fireTv) {
    features.push({ $: { 'android:name': MICROPHONE_FEATURE, 'android:required': 'false' } });
  }
  return androidManifest;
}

function withBeatMicrophone(config) {
  const fireTv = process.env.EXPO_FIRE_TV === '1';
  config = withInfoPlist(config, (mod) => {
    ensureMicrophoneUsage(mod.modResults);
    return mod;
  });
  return withAndroidManifest(config, (mod) => {
    applyBeatMicrophoneManifest(mod.modResults, fireTv);
    return mod;
  });
}

module.exports = withBeatMicrophone;
module.exports.ensureMicrophoneUsage = ensureMicrophoneUsage;
module.exports.applyBeatMicrophoneManifest = applyBeatMicrophoneManifest;
module.exports.MICROPHONE_USAGE = MICROPHONE_USAGE;
module.exports.RECORD_AUDIO = RECORD_AUDIO;
