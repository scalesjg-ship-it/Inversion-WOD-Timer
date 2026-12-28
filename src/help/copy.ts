import { modeTitle } from '../timer/labels';
import type { TimerMode } from '../timer/types';

/**
 * Help copy. The remote sentences follow `backStep` in src/tv/timerTransport.ts:
 * Back on a running clock pauses and stays. Back on a clock that is already
 * paused stays once, and the next Back leaves. Select pauses or resumes.
 */

export type HelpPlatform = 'appletv' | 'androidtv' | 'phone';

export interface HelpBlock {
  id: string;
  title: string;
  body: string;
}

export function helpPlatform(input: { os: string; tv: boolean }): HelpPlatform {
  if (input.tv && input.os === 'ios') return 'appletv';
  if (input.tv) return 'androidtv';
  return 'phone';
}

/** One line per timer mode. Adding a mode fails the build until this record grows. */
export const HELP_MODE_LINES: Record<TimerMode, string> = {
  forTime: 'Count up until you finish. Add a cap when the workout has one.',
  amrap: 'Countdown. As many reps or rounds as possible.',
  emom: 'Every X minutes. The clock resets when the interval does.',
  intervals: 'Work, rest, and rounds. Tabata is 20 seconds on and 10 seconds off for eight rounds. BJJ, boxing, MMA, and Muay Thai are one tap.',
  countdown: 'Any length, with warning beeps. Save it with your other presets.',
  multi:
    'Several parts back to back, each its own mode, with optional rest between them. A new part has its own chime, apart from the round bell. Finish in a For Time part moves on to the next part. Save the whole workout as one preset.',
};

const MODE_ORDER: TimerMode[] = ['forTime', 'amrap', 'emom', 'intervals', 'countdown', 'multi'];

function watchBlock(platform: HelpPlatform): HelpBlock {
  switch (platform) {
    case 'appletv':
      return {
        id: 'help-watch',
        title: 'Apple Watch',
        body: 'On an Apple TV 4K with tvOS 16 or later, the watch and this Apple TV use the same Wi-Fi and the same iCloud account, or a Family Sharing account. Open the Anthem Gym Timer watch app. On the Apple TV, open Settings, choose Remote, then Pair Apple Watch. Apple TV HD, and a 4K that cannot use that direct link, pairs with a 6-digit code instead. The TV shows the code, you enter it once on the watch, and both need internet. After that they reconnect on their own. The watch can start, pause, resume, and reset. It taps your wrist when the round or phase changes, and when the timer finishes. Unpair watch in Settings, or Forget TV on the watch, ends that pairing. The messages are not stored on a server.',
      };
    case 'phone':
      return {
        id: 'help-watch',
        title: 'Apple Watch',
        body: 'The watch can start, pause, resume, and reset a TV. An Apple TV 4K on tvOS 16 or later can pair on the same Wi-Fi with the same iCloud account, or Family Sharing. Apple TV HD, Fire TV, Android TV, and Vega OS 2.0 pair with a 6-digit code: the TV shows it, you enter it on the watch, and both need internet. Open the Anthem Gym Timer watch app, then on the TV open Settings, choose Remote, then Pair Apple Watch. The watch taps your wrist when the round or phase changes. Forget TV on the watch, or Unpair watch in Settings, ends a code pairing. Those messages are not stored on a server.',
      };
    case 'androidtv':
      return {
        id: 'help-watch',
        title: 'Apple Watch',
        body: 'Open the Anthem Gym Timer watch app. On this TV, open Settings, choose Remote, then Pair Apple Watch. The TV shows a 6-digit code. Enter it once on the watch. Both need internet. After that they reconnect on their own. The watch can start, pause, resume, and reset. It taps your wrist when the round or phase changes, and when the timer finishes. Unpair watch in Settings, or Forget TV on the watch, ends that pairing. The messages are not stored on a server.',
      };
    default: {
      const unexpected: never = platform;
      return unexpected;
    }
  }
}

function remoteBlock(platform: HelpPlatform): HelpBlock {
  switch (platform) {
    case 'appletv':
    case 'androidtv':
      return {
        id: 'help-remote',
        title: 'Remote',
        body: 'Select pauses or resumes. Back on a running timer pauses it and stays. Back again leaves. If Select already paused the timer, the first Back stays and the next Back leaves. Play/Pause also toggles the clock. Finish ends a For Time workout. Reset asks "Are you sure?" before it returns to the start, and Back closes that question. In AMRAP and For Time, press Up to count a round and Down to undo the last one. For Time shows each round\'s split, and the finish shows rounds, splits, and the fastest and slowest round.',
      };
    case 'phone':
      return {
        id: 'help-remote',
        title: 'Timer controls',
        body: 'Tap the clock to pause or resume. Finish ends a For Time workout. Reset asks "Are you sure?" before it returns to the start. Back leaves the timer. In AMRAP and For Time, tap +1 ROUND each time a round is done, and Undo if you tapped by mistake. At the finish, add the reps from the last partial round.',
      };
    default: {
      const unexpected: never = platform;
      return unexpected;
    }
  }
}

function logoBlock(platform: HelpPlatform): HelpBlock {
  switch (platform) {
    case 'appletv':
      return {
        id: 'help-logo',
        title: 'Gym branding',
        body: 'On the Settings tab, open Brand to type the gym name. Look, Colors, and Display set templates, accent, digit, and background colors. Display has Holiday animations, on by default: on a holiday the timer plays a light animation behind the logo and keeps the gym colors. Colors also has Festive theme: Off, Auto (by date), Christmas, Halloween, 4th of July, New Year\'s, St. Patrick\'s, Valentine\'s Day, Thanksgiving, and Cinco de Mayo. Auto follows the date. Off keeps the gym colors and stops the date animation. A holiday look adds character marks and a rare flyover behind the logo and leaves the clock and the three-second warning in front. Open Logo and scan the QR code with your phone camera. The phone and this TV need the same Wi-Fi. The photo is saved on this TV and is not sent to a server.',
      };
    case 'androidtv':
      return {
        id: 'help-logo',
        title: 'Gym branding',
        body: 'On the Settings tab, open Brand to type the gym name. Look, Colors, and Display set templates, accent, digit, and background colors. Display has Holiday animations, on by default: on a holiday the timer plays a light animation behind the logo and keeps the gym colors. Colors also has Festive theme: Off, Auto (by date), Christmas, Halloween, 4th of July, New Year\'s, St. Patrick\'s, Valentine\'s Day, Thanksgiving, and Cinco de Mayo. Auto follows the date. Off keeps the gym colors and stops the date animation. A holiday look adds character marks and a rare flyover behind the logo and leaves the clock and the three-second warning in front. Open Logo and scan the QR code with your phone camera. Android TV and Fire OS need the same Wi-Fi. Vega OS uses internet: the phone opens the hosted logo page, sends the photo, and the TV saves it. The photo is not stored on a server.',
      };
    case 'phone':
      return {
        id: 'help-logo',
        title: 'Gym branding',
        body: 'On the Brand tab, set the gym name, colors, templates, and Festive theme, and pick a logo from Photo library or Files. Holiday animations is on by default: on a holiday the timer plays a light animation and keeps the gym colors. Festive theme offers Off, Auto (by date), Christmas, Halloween, 4th of July, New Year\'s, St. Patrick\'s, Valentine\'s Day, Thanksgiving, and Cinco de Mayo. Auto follows the date. Off keeps the gym colors and stops the date animation. A holiday look adds character marks and a rare flyover behind the logo. The look stays on this phone. To send a logo to the gym TV, open Settings, then Logo, and scan its QR code. Apple TV, Android TV, and Fire OS need the same Wi-Fi. Vega OS uses the hosted logo page and internet instead. A paired phone can also send this phone’s gym name and logo from the Remote tab.',
      };
    default: {
      const unexpected: never = platform;
      return unexpected;
    }
  }
}

function soundBlock(platform: HelpPlatform): HelpBlock {
  const where = platform === 'phone' ? 'On the Brand tab, Voice countdown' : 'On the Settings tab, open Sound. Voice countdown';
  return {
    id: 'help-sound',
    title: 'Voice countdown',
    body: `${where} says three, two, and one before a round, a rest, or get ready ends. It stays off until you turn it on. The beep at zero still plays. A phone that is locked keeps the beeps for those three seconds. The Apple Watch still taps and does not speak.`,
  };
}

function beatBlock(platform: HelpPlatform): HelpBlock {
  const where = platform === 'phone' ? 'On the Brand tab, Beat ring' : 'On the Settings tab, open Display. Beat ring';
  const listen =
    platform === 'appletv'
      ? 'Apple TV listens through a Continuity Microphone on a nearby iPhone or iPad, or a paired Bluetooth headset. It has no microphone of its own.'
      : platform === 'androidtv'
        ? 'Fire TV and Android TV do not listen. A paired phone with Beat ring on sends the beat, or use Tap tempo.'
        : 'The phone uses its microphone only after you turn Beat ring on. Audio is not recorded. A paired phone sends the beat time to the TV.';
  return {
    id: 'help-beat',
    title: 'Beat ring',
    body: `${where} draws a pulse around the clock in time with music in the gym. It stays off until you turn it on. ${listen} Style is Pulse ring, Equalizer, or Glow. Tap tempo, or the BPM buttons, keep it moving with no microphone.`,
  };
}

function presetBlock(): HelpBlock {
  return {
    id: 'help-presets',
    title: 'Presets',
    body: 'On a timer setup, Save preset stores the current setup under a name. Select a saved name to load it. Update replaces that preset with the setup on screen. Rename changes the name. Delete asks you to confirm, then removes it from this device. Two presets for the same timer cannot share a name.',
  };
}

function phoneRemoteBlock(platform: HelpPlatform): HelpBlock {
  const tv =
    'Open Settings, choose Remote, then Pair a phone. Scan the QR code with the phone camera, or open the Remote tab in Anthem Gym Timer on the phone and type the 6-digit code.';
  const what =
    'One phone can pair with up to 6 TVs and run them together, so the gym clocks stay in step. The phone can start, pause, resume, and reset, move a clock 10 seconds, step between rounds, count a round, and start a preset. A paired phone can also send its gym name and logo. Those actions go to every TV that is connected. A TV that is off catches up when it comes back. On Apple TV, Android TV, and Fire OS, the phone talks to each TV on the same Wi-Fi when it can. Vega OS 2.0 uses the cloud relay. Otherwise both need internet, and the messages are not stored on a server. Several phones can still pair with one TV. Unpair one TV on the phone, or on that TV under Remote. Add another TV from the Remote tab.';
  switch (platform) {
    case 'appletv':
    case 'androidtv':
      return { id: 'help-phone-remote', title: 'Phone remote', body: `${tv} ${what}` };
    case 'phone':
      return {
        id: 'help-phone-remote',
        title: 'Phone remote',
        body: `Run a TV that has Anthem Gym Timer from this phone. On the TV: ${tv} ${what}`,
      };
    default: {
      const unexpected: never = platform;
      return unexpected;
    }
  }
}

export function helpSections(platform: HelpPlatform): HelpBlock[] {
  const modes = MODE_ORDER.map((mode) => ({
    id: `help-mode-${mode}`,
    title: modeTitle(mode),
    body: HELP_MODE_LINES[mode],
  }));
  return [
    watchBlock(platform),
    remoteBlock(platform),
    phoneRemoteBlock(platform),
    logoBlock(platform),
    presetBlock(),
    soundBlock(platform),
    beatBlock(platform),
    ...modes,
  ];
}

export function helpVersionLine(version: string | null | undefined, build: string | null | undefined): string {
  const versionText = (version ?? '').trim() || '1.0.0';
  const buildText = (build ?? '').trim();
  return buildText ? `Version ${versionText} (${buildText})` : `Version ${versionText}`;
}

/** Up from the first section returns to the tab bar. Down from the last stays. */
export function helpNeighbors(ids: readonly string[]): { id: string; up: string | null; down: string | null }[] {
  return ids.map((id, index) => ({
    id,
    up: index === 0 ? null : (ids[index - 1] ?? null),
    down: index === ids.length - 1 ? id : (ids[index + 1] ?? id),
  }));
}
