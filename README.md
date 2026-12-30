# Anthem Gym Timer

Anthem Gym Timer is a gym timer for any gym that wants the clock with its own name, colors, and logo. One Expo codebase ships to iPhone, iPad, Apple TV, Google Play (phones and Android TV from one app bundle), a sideloadable Android APK, Amazon Fire TV on Fire OS, and Vega OS 2.0.

The default gym name is Your Gym. A gym can replace the name, work/rest colors, and logo on the device. Nothing is uploaded. A name already saved on a device stays until someone edits it or resets branding.

Store-name availability for “Anthem Gym Timer” was not checked. This repository does not make a trademark claim. Search App Store Connect and the Amazon Appstore before you lock the display name.

The older timer at `https://github.com/scalesjg-ship-it/wod-chrono-beast` was not readable from this environment (GitHub returned 404). The clock in this repo is new.

## Modes

Conditioning (WOD tab):

- **For Time** counts up, with an optional cap, after a lead-in (default 10 seconds).
- **AMRAP** counts down for the chosen length.
- **EMOM** repeats an interval (every X minutes, or any other length) for a number of rounds. There is no extra rest segment; the next interval starts when the previous one ends.
- **Tabata** defaults to 20 seconds on, 10 seconds off, 8 rounds.
- **Intervals** is custom work, rest, and rounds.
- **Countdown** is any length, with hours, minutes, and seconds, quick adds (+30s, +1m, +5m), a lead-in that can be zero, and warning beeps at 1:00, 0:30, 0:10, and the last 3 seconds.

The last round never adds a trailing rest.

- **Multi-part** runs several of those modes back to back in one timer, for example AMRAP 12, rest 2:00, EMOM 10 × 1:00, Tabata. The builder adds, reorders (Move up / Move down), and removes parts, sets the rest before each next part (none, 0:30, 1:00, 2:00, or 3:00), and saves the whole workout as one named preset. Edit opens the normal setup screen for that part's mode, without a lead-in; a Countdown part is edited in place.
  - One lead-in runs before the first part. Parts have no lead-in of their own, and the last part never rests after itself.
  - A For Time part before the last needs a cap (20:00 if none was set), or the parts after it could never start. Finish part in a For Time part moves straight on to what follows it.
  - The running clock shows "Part 2 of 3 · EMOM 10 × 01:00" and "Next: Tabata". A new part plays its own chime (`assets/sounds/part.wav`, three rising notes) instead of the start horn or the round bell. The locked-screen notification says "Part 2: EMOM 10 × 01:00".
  - The phone keeps at most 60 cue notifications pending (`PENDING_NOTIFICATION_LIMIT`), counted across all parts, nearest first. When a long workout has more, the app schedules again once half of them have played, and again whenever it comes back to the foreground.
  - Single-mode timers and presets are unchanged and are not migrated.

Rounds tab, for jiu-jitsu and striking:

- Round length, rest length, round count, lead-in, and a warning before the round ends (off, 10 seconds, 30 seconds, or any other value shorter than the round).
- Built-in presets: **BJJ roll** 5:00 / 1:00, **Boxing** 3:00 / 1:00, **MMA** 5:00 / 1:00, **Muay Thai** 3:00 / 1:00 × 5 rounds. Muay Thai round length is the common gym class, not a stadium contract.
- Custom round presets are saved on the device, along with named presets for every other mode.

Every conditioning mode, the countdown, and the rounds screen can save as many named presets as you want. They stay in local storage on that phone or TV (`americana.presets.v1`). Nothing is uploaded. A preset can be loaded back into the setup, started directly, renamed, updated, or deleted. The WOD tab lists them under My presets when any are saved. Countdown and round presets saved by earlier versions are migrated into that same list.

The running clock is sized for the room, in portrait and landscape. Work and rest use different colors. Tap the clock to pause or resume. Reset is a separate control. For Time also has Stop, which freezes the elapsed time. The screen stays awake while the timer is running.

## Audio, haptics, and the lock screen

While Anthem Gym Timer is on screen it plays a tick for the lead-in, a horn for the start and for the end of rest, a warning, and a bell at the end of a round. Those cues also trigger haptic feedback on a phone. Playback is configured to play in silent mode and to duck other audio.

When a timer starts, upcoming cues are scheduled as local notifications (up to 60, the practical iOS pending-notification cap). The app is in the foreground, those notifications stay quiet and the in-app horn plays. When the phone is locked or the app is backgrounded, the notification sound is what rings. On Android the trigger uses alarm-clock delivery so the bell is less likely to be deferred. That needs the exact-alarm permission and a Play Console declaration (see below).

The on-screen digits are computed from a start timestamp, so leaving the app does not drift the clock. Coming back shows the right phase.

## Beat ring

Beat ring is off until you turn it on. On a phone it is on the Brand tab, under Display. On a TV it is Settings → Display. The microphone permission is asked only when the switch is turned on, never at launch.

The ring draws outside the digits, so the clock does not get smaller. Pulse ring is a neon frame, Equalizer is a bar frame, and Glow is a soft light behind the numbers. Sensitivity changes how readily a beat shows. Tap tempo and the BPM buttons keep it moving when nothing is listening.

An iPhone or iPad uses its own microphone. Apple TV (tvOS 17, Apple TV 4K 2nd generation or later) uses a Continuity Microphone from a nearby iPhone or iPad, or a paired Bluetooth headset. Fire TV cannot grant this app a microphone, and Android TV does not use the remote’s voice button. On those TVs, a paired phone with Beat ring on sends the beat time over the existing remote link, or you set a tempo on the TV. The link carries a timestamp and a tempo. Audio is not recorded, stored, or sent.

Custom notification sounds and background audio are not fully available in Expo Go. Use an EAS development, preview, or production build to hear locked-screen bells. iOS and Android can still delay or silence notifications under Focus, battery savers, or a denied permission.

## Branding

The Brand tab stores, on this device only:

- Gym name
- Colors for work, rest, lead-in, warning, the clock digits, the background, and the accent. Each one has swatches, a hue strip, and a hex field, and the open color row shows a ring and a dot on the swatch that is in use. Preset templates are Default, Dark, High-contrast, Neon, and Fight (red/blue), plus a few more one-tap looks. If a digit color cannot be read on the background, Anthem Gym Timer swaps in black or white.
- Holiday animations sits under Display and is on by default. On a holiday the timer plays a light animation behind the logo and keeps the gym name, logo, and colors. Auto (by date) in Festive theme does the same. Windows live in `src/branding/holidayCalendar.ts`: New Year's Dec 31–Jan 1 (fireworks, confetti, champagne, and a year sparkle), Valentine's Day Feb 14 (hearts and a cupid flyover), St. Patrick's Mar 17 (shamrocks, hats, pots of gold, and a rainbow flyover), Cinco de Mayo May 5 (papel picado, maracas, and a sombrero flyover), July 4th Jul 3–4 (fireworks, flags, and an eagle flyover), Halloween Oct 28–31 (ghosts, bats, jack-o'-lanterns, and a witch flyover), Thanksgiving the fourth Thursday of November and the Friday after (falling leaves, turkeys, pumpkins, pie, and a turkey flyover), Christmas Dec 20–26 (snowfall, trees, presents, and a Santa sleigh flyover). A flyover crosses about every 45–90 seconds and stays faint behind the clock. Reduce Motion shows the same marks still.
- Festive theme sits with the color controls. Off keeps the gym colors and stops the date animation. Christmas, Halloween, 4th of July, New Year's, St. Patrick's, Valentine's Day, Thanksgiving, and Cinco de Mayo swap in a holiday palette and a light animation behind the logo. The clock, the gym logo, and the yellow warning or red rest wash stay in front.
- To preview a holiday without changing the device date, use a development build: Brand (phone) or Settings → Colors (TV) shows Preview holiday chips. The Brand preview and the timer both play that holiday, including the flyover. On the web, `?holidayPreview=halloween` (or another holiday id) does the same.
- A logo from the photo library or from Files on a phone. Any image is accepted. It is resized and kept locally. The default placement is a large faded watermark, about 88% of the shorter screen edge, centered. Full bleed (optional blur) and a corner mark are the other placements.
- Every TV can type the gym name under Settings → Brand, and set templates, accent, digit, background colors, and Festive theme under Look, Colors, and Display. That matches the phone Brand tab.
- On Apple TV, Android TV, and Fire OS, Settings → Logo shows a QR code. Scan it with a phone on the same Wi-Fi, pick a logo, and optionally set the gym name, colors, and placement. The TV saves that logo with the same resize step as a photo picked on the device. The page is served by the TV. The image is not sent to a server on the internet. The listener stops when you leave Settings, or after 10 minutes. If the TV cannot open that link, paste an https image address in the same Logo section.
- On Vega OS 2.0, Settings → Logo shows a QR code that opens the hosted `site/logo.html` page. The phone needs internet, not the TV's Wi-Fi address. The photo travels over the Supabase Realtime relay and is not stored. Set `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `LOGO_UPLOAD_ORIGIN` (the https origin of the deployed `site/` folder) in the Vega build. A paired phone can also send its gym name and logo from the Remote tab.
- Reset to default, which restores the name Your Gym and the default colors and clears the logo.

Every mode has a lead-in length, including zero.

## Develop

Requirements: Node 20 or newer, npm. The repo `.npmrc` sets `legacy-peer-deps=true`. `react-native-tvos` is published as a prerelease (`0.88.1-0`), so a plain `npm ci` fails peer resolution without that file. EAS Build reads the same `.npmrc`.

```bash
npm install
npm test
npm run typecheck
npm run lint
npx expo start
```

`npm test` runs the timer unit tests (lead-in boundaries, work/rest transitions, warnings, pause accuracy, caps, cue sounds).

## Update banner

Each store build fetches `store/update-manifest.json` from `main` on GitHub (`raw.githubusercontent.com`, repository `Inversion-WOD-Timer`, path `store/update-manifest.json`). The file has one entry per platform: `ios`, `tvos`, `android` (Google Play phones and Android TV), `firetv`, and `vega`. Each entry has `latestVersion`, optional `latestBuild`, optional `minimumVersion` (informational only), `enabled`, and the store URL for that platform.

Bump an entry only after that store's release is publicly live. Until then the installed app matches `latestVersion` and the prompt stays hidden. Phones show a dismissible banner. TVs show a small modal on the idle home screen: focus starts on **Later**, **Update** sits next to it, and Menu or Back dismisses it. Both appear only on an older install, only on home and the other idle tabs, and never during setup, countdown, a workout, or a running clock. **Later** hides it for that `latestVersion`; a newer published version shows it again. After the user updates, the next check hides it with no tap. A failed or offline fetch shows nothing. There is no forced update.

Watch updates with the iPhone app, so the watch has no banner.

In the Expo CLI, press `w` for the web preview, or run `npx expo start --web`. A phone can use Expo Go for the clock UI. Background bells need a build:

```bash
npm install -g eas-cli
eas login
eas build --profile development --platform android
eas build --profile development --platform ios
```

The iOS development profile builds a simulator binary. A physical iPhone needs a preview or production build, or a development profile edited to `"simulator": false`.

## Television

Apple TV, Fire TV, and the Google Play app bundle set `EXPO_TV=1`, which `@react-native-tvos/config-tv` reads during EAS prebuild. Phone sideload, development, and preview builds leave it unset. On Android, `EXPO_TV=1` adds `LEANBACK_LAUNCHER` and sets `android.hardware.touchscreen` and `android.software.leanback` to `required="false"`. It keeps `LAUNCHER`, so the same binary still installs on phones. `Platform.isTV` is read from the device at runtime (`uiMode === 'tv'`), not from `EXPO_TV`. The Play profile also sets `EXPO_KEEP_ADAPTIVE_ICON=1` so the Fire TV launcher drawable is not used as the phone icon. The TV home row still uses `android:banner`. The app uses `react-native-tvos@0.88-stable`, the TV fork that matches Expo SDK 58 (React Native 0.88).

On the running timer:

| Remote | Action |
| --- | --- |
| Select, or Play/Pause | Start or pause |
| Long-press select | Reset, after a confirm |
| Left, Rewind, or swipe left | Back 10 seconds, or the previous round for Rounds, Intervals, and Tabata |
| Right, Fast Forward, or swipe right | Forward 10 seconds, or the next round for those modes |
| Up or swipe up | Show Back and Reset (browser preview only; the TV keeps them on screen) |
| Down or swipe down | Hide those controls (browser preview only) |
| Up (press, not swipe), AMRAP and For Time | Count one round |
| Down (press, not swipe), AMRAP and For Time | Undo the last counted round |
| Back or Menu | Leave the timer for the mode list |

D-pad and select cover every action. On a TV the timer buttons stay on screen with nothing focusable above or below them, so Up and Down were unused there; they now count rounds in AMRAP and For Time. Swipes do not count, so a thumb resting on the Siri Remote cannot add a round. Reset still goes through its confirm, and counting never moves the clock.

Round counting (AMRAP and For Time) works on the phone too: a full-width **+1 ROUND** bar above the timer buttons, with Undo beside it, and a paired phone remote has the same buttons. Each tap records the workout clock (time since the lead-in, paused time excluded), so pausing never stretches a split. Two taps within a second are one round. For Time shows the split for each round under the clock. When the clock finishes, a summary shows rounds plus any reps entered for the last partial round, the splits, and the fastest and slowest round. Reps are entered on a phone only: on the phone's own timer, or from a paired phone remote for the TV. The TV remote cannot enter them. Counting another full round clears the reps entered for the previous partial round. Fastest and slowest need at least two rounds, and a tie goes to the earlier round. The count lives in memory for that timer session only: Reset or Go again clears it, and it is never saved or uploaded. Home and the microphone button stay with the TV. On Brand, scan the QR code with a phone on the same Wi-Fi to send a logo. Remove logo stays on the remote. A guest network that isolates devices will not connect.

### Apple Watch

On an Apple TV 4K with tvOS 16 or later, open Settings → Remote, press Pair Apple Watch, and pick the watch. That link stays on the local network. DeviceDiscoveryUI does not run on Apple TV HD, Fire TV, Android TV, or Vega OS 2.0. There, and as a fallback on 4K after you leave the picker, the TV shows a 6-digit code. Enter it once on the watch. Both devices need internet. After that they reconnect on their own until you press Unpair watch on the TV or Forget TV on the watch. The watch can start, pause, resume, and reset any of those TVs.

The code only names the first channel (`americana-pair-<code>`). The saved pairing uses a long random channel (`americana-session-<id>`) and one HMAC-SHA256 secret. Messages are Supabase Realtime broadcast frames. Nothing is written to a database.

Set these in the build environment for both the iOS build (the watch ships inside the iPhone app) and the tvOS build. Do not commit the values. Use the anon key, never the service role key.

- `SUPABASE_URL` — `https://<project-ref>.supabase.co`
- `SUPABASE_ANON_KEY` — the project anon key
- `LOGO_UPLOAD_ORIGIN` — Vega OS 2.0 only. The https origin of the deployed `site/` folder, for example `https://timer.example`. The Logo QR opens `{LOGO_UPLOAD_ORIGIN}/logo.html`.

`app.config.js` copies the Supabase values to `extra.supabaseUrl` and `extra.supabaseAnonKey`, and `LOGO_UPLOAD_ORIGIN` to `extra.logoUploadOrigin`. The Vega build reads the same three variables from its environment through `vega/shims/expo-constants.ts`. `plugins/withAppleWatch.js` copies the Supabase values into the app Info.plist and the watch target’s build settings. Empty strings are the placeholders until you set the variables. See the pull request notes for the Supabase project toggles. Realtime must allow public channels, and broadcast replay stays off. Deploy `site/` (including `logo.html` and `logo.js`) before a Vega logo QR can open.

### Phone remote

A phone running the app can drive any TV build (Apple TV, Android TV, Fire OS, and Vega OS 2.0). On the TV, Settings → Remote → Pair a phone shows a QR code and a 6-digit code. Vega has no local TCP port, so its QR leaves out `lan=` and the phone uses the Supabase Realtime relay. On the phone, the Remote tab has the clock mirror (time, phase color, round), Start/Pause/Resume, ±10 s, previous/next round, Reset, the TV's presets, and Send gym name and logo to TV. Several phones can pair with one TV (up to eight controllers, watches included; the oldest phone drops first). Unpair works from either side: the side that unpairs sends a signed `bye`, and the other side forgets the pairing.

The watch and the phone share one protocol (`src/remote/protocol.ts`, newline-delimited JSON, version 1) and one pairing stack (`src/remote/relay/`). The watch only knows `state`, `event`, `ack`, and its four commands, and ignores the rest. Phones add `seekBack`, `seekForward`, `previousRound`, `nextRound`, `preset`, and `sync` commands, optional state fields (`color`, `label`, `active`, `canSeek`, `canStep`, `lan`), a `presets` list, and `bye`. `src/watch/*` re-exports the shared modules under the old names.

- **Pairing.** The QR code is `americana://remote?code=<6 digits>&t=<one-time token>&lan=<ip:port>`, opened by the phone's camera app, so the app does not ask for camera access. With the token, the phone proves it in its hello (`HMAC(token, "hello." + nonce)`), and the TV wraps the secret with `HMAC(token, "wrap." + pairingId + "." + nonce)` instead of sending it in the clear. A typed code, and every Apple Watch, gets the plain offer the watch already understood.
- **Transport.** Apple TV, Android TV, and Fire OS listen on TCP port 47820 (or a free port if that one is taken) with the same line framing. Each frame is the relay envelope plus `pid`, signed with that phone's secret. The handshake on that port needs the QR proof. The phone tries the LAN first, keeps the Realtime session open as a fallback, and moves back to the LAN when a state line reports a new `lan` address. Vega OS 2.0 never opens that TCP port. Its pairing QR has no `lan` address, so the phone uses Realtime only. Without `SUPABASE_URL`/`SUPABASE_ANON_KEY` in the build, LAN TVs keep the local path and Vega shows that phone remote is unavailable.
- **Storage.** The TV keeps every controller under `americana.remote.pairings.v1`. The first launch after this update moves the single watch record from `americana.watch.relay.v1` into that list, so a paired watch stays paired. The phone keeps its TV under `americana.remote.phone.v1`.

### Local logo transfer

The TV listens with [`react-native-tcp-socket`](https://github.com/Rapsssito/react-native-tcp-socket). Its podspec includes tvOS (`:tvos => "10.0"`) and the iOS implementation is CocoaAsyncSocket, which also ships a tvOS target. Android uses `java.net.ServerSocket`, which Fire TV can run. `expo-network` `getIpAddressAsync` is supported on tvOS and supplies the address in the QR code. The code itself is drawn from the pure JavaScript `uqr` matrix with views, so the screen does not add another native graphics library.

The phone may send one JPEG, PNG, or HEIC up to 10 MB. The bytes are written to a temp file and passed through `prepareLogo`, the same resizer a local pick uses. If that TV cannot decode HEIC, the page asks for a JPEG or PNG. The QR contains a one-time token. A second send needs the new code shown after a successful save.

`NSLocalNetworkUsageDescription` is set for the local listener. tvOS does not show a local-network permission prompt. Android release builds do not turn on cleartext traffic for the public internet: the TV is the server, and the phone browser is the client. `INTERNET` is declared so the TV can accept the connection. `CHANGE_NETWORK_STATE`, which the socket library's manifest requests, is blocked. It is not needed to listen.

## What you need before the stores

Bundle id, set in `app.json` for iOS, tvOS, Google Play, the sideload APK, and Fire TV: `com.garrettscales.americana`. Register that id before the first upload. It cannot be changed after that upload.

- Apple Developer Program, individual account, already Garrett's.
- An Amazon Appstore developer account.
- A Google Play Console app for `com.garrettscales.americana`, with phones and Android TV on the same release artifact. There is no Play `eas submit` profile. Upload the `.aab` in the console.
- Display name **Anthem Gym Timer**. Whether it is free on App Store Connect, Google Play, or Amazon was not checked.
- Privacy and support pages live in `site/`. Deploy that folder to Vercel as a static site (root directory `site`, no build command). Use the deployed `/privacy` and `/support` URLs in App Store Connect, Google Play, and Amazon.
- Listing copy is in `store/listing.md`. Store screenshots are in `store/screenshots/`.
- The Expo project is `scalesgym/americana` (`extra.eas.projectId` in `app.json`). Do not run `eas init` again unless that project is gone.

Store art is generated from `assets/brand/americana-mark.svg` by `python3 scripts/render-brand.py`. Review the mark before you upload it. The files are:

- `assets/images/icon.png` — 1024×1024 iOS icon
- `assets/images/android-icon-foreground.png`, `android-icon-background.png`, `android-icon-monochrome.png`
- `assets/images/splash-icon.png`, `favicon.png`, `notification-icon.png`
- `assets/tv/tvos-icon-front-1280x768.png` and `tvos-icon-back-1280x768.png`, plus 800×480 and 400×240 layers
- `assets/tv/topshelf-1920x720.png`, `topshelf-3840x1440.png`, `topshelf-wide-2320x720.png`, `topshelf-wide-4640x1440.png`
- `assets/tv/android-tv-banner.png` (320×180) — Android TV home-row banner (`android:banner`)
- `assets/tv/android-tv-icon.png` (512×512, square) — drawable config-tv assigns to `android:icon` on Fire TV. A wide bitmap is cropped out of the hero circle. The Play profile restores the adaptive phone icon instead
- `assets/store/amazon-icon-512.png`, `amazon-icon-114.png` — square store icons. Upload these in the Amazon console
- `assets/store/firetv-background-1280x720.png` — 1280×720 Fire TV app icon, opaque, mark centered so a circular crop still shows it
- `assets/store/firetv-background-1920x1080.png` — opaque background for the Apps-row mini detail. The mark sits in the right-hand safe zone, which is the circle at the top right. A left-aligned banner leaves that circle blank. Re-upload this file in the Amazon console after a new APK; the console image is what Fire TV draws there

## Build with EAS

| Profile | Use |
| --- | --- |
| `development` | Phone dev client. iOS simulator. Android APK. `EXPO_TV` unset. |
| `preview` | Phone internal install. `EXPO_TV` unset. |
| `production-ios` | iOS App Store binary. `EXPO_TV` unset. |
| `production-tvos` | Apple TV binary. `EXPO_TV=1`. |
| `production-android-apk` | Sideloadable phone APK. Not for Google Play. `EXPO_TV` unset. |
| `production-google-play` | Google Play app bundle for phones and Android TV. `EXPO_TV=1` and `EXPO_KEEP_ADAPTIVE_ICON=1`. |
| `production-firetv` | Fire TV APK for the Amazon Appstore. `EXPO_TV=1`. |

```bash
eas login
eas build --profile production-ios --platform ios
eas build --profile production-tvos --platform ios
eas build --profile production-android-apk --platform android
eas build --profile production-google-play --platform android
eas build --profile production-firetv --platform android
```

`eas.json` submit profiles `production-ios` and `production-tvos` set the App Store Connect app id and Apple team id. The App Store Connect API key is not in the repo. `eas submit` prompts for it, or you can set `EXPO_ASC_API_KEY_PATH`, `EXPO_ASC_KEY_ID`, and `EXPO_ASC_ISSUER_ID` in the environment. There is no Google Play submit profile. Upload the `production-google-play` `.aab` in Play Console.

tvOS uses the same distribution certificate as iOS and a separate tvOS provisioning profile. EAS creates iOS profiles. For `production-tvos`, create the tvOS profile in the Apple developer site, download it, and supply it as a local credential. See the Expo TV guide.

## App Store (iPhone, iPad, and Apple TV)

1. Register the App ID `com.garrettscales.americana` on the existing individual Apple Developer account.
2. Create the iOS app in App Store Connect. Name Anthem Gym Timer if it is available. SKU `americana`.
3. Add the tvOS version to that app (same bundle id) or create a separate tvOS app if you want a different listing. Same id is the proposal.
4. Build with `production-ios` and `production-tvos`. Submit with `eas submit --profile production-ios --platform ios` and `eas submit --profile production-tvos --platform ios`. Both profiles target App Store Connect app `6833266123` on team `BNP9QFC679`. Supply the API key in the environment. Transporter still works if you download the `.ipa`. The tvOS upload needs the tvOS provisioning profile in place first.
5. Ready in the repo, still yours to upload:
   - iPhone screenshots: `store/screenshots/iphone-6.9/` (1320×2868) and `store/screenshots/iphone-6.5/` (1284×2778)
   - iPad screenshots: `store/screenshots/ipad-13/` (2064×2752 portrait or 2752×2064 landscape; 2048×2732 also accepted). Required because `ios.supportsTablet` is true. The 13-inch set covers every iPad size, so 11-inch screenshots are optional. Capture them from the iPad Pro 13-inch simulator; the folder is empty until you do. Check the current sizes in App Store Connect's screenshot specifications before you upload.
   - Apple TV screenshots: `store/screenshots/apple-tv/` (1920×1080)
   - The 1024 icon, tvOS layers, and Top Shelf images listed above
   - Description, keywords, and age-rating answers in `store/listing.md`
   - Support and privacy URLs after you deploy `site/`
6. Still required in App Store Connect:
   - Age rating and App Privacy (photos stay on device, notifications are local, no tracking)
   - Export compliance: `ITSAppUsesNonExemptEncryption` is already false
   - Reviewer note: on-device timer, no account. On Apple TV, use the remote: select starts and pauses, menu leaves the timer.

## Google Play (phones and Android TV)

Play Console is set to use the same release track and artifacts as the mobile app. One bundle is the right upload.

1. Build with `eas build --profile production-google-play --platform android`.
2. Upload that `.aab` to the Play track. Package name: `com.garrettscales.americana`. Display name stays Anthem Gym Timer.
3. The manifest from this profile is the phone-and-TV manifest described in `store/listing.md`. A phone-only bundle (`EXPO_TV` unset) has no `LEANBACK_LAUNCHER` and Play will not offer it on Android TV. A TV-only bundle (`androidTVRequired: true`) would drop phones.
4. Listing copy is in `store/listing.md`. Phone and Android TV screenshots are already saved in Play Console.

## Amazon Appstore (Fire TV) and sideload

1. Open an Amazon developer account and create the app in the Appstore console.
2. Upload the APK from `eas build --profile production-firetv --platform android`.
3. Package name: `com.garrettscales.americana`.
4. Ready in the repo, still yours to upload:
   - `assets/store/amazon-icon-512.png`, `amazon-icon-114.png`, and the Fire TV backgrounds
   - Fire TV screenshots in `store/screenshots/fire-tv/` (1920×1080)
   - Short and long description in `store/listing.md`
   - Privacy policy URL after you deploy `site/`
5. Target the Fire TV device family in the console.
6. The phone sideload file is the `production-android-apk` build. Install it with `adb install`. It is not a store upload.

## Not in this version

- No accounts, cloud sync, or shared gym profiles. Branding is per device, including each TV. A phone can hand a logo to Apple TV, Android TV, or Fire OS on the same Wi-Fi. That transfer stays on the local network. Vega OS 2.0 receives a logo over the Realtime relay after the phone scans the TV QR code. Apple Watch and phone-remote messages go through Supabase Realtime only long enough to deliver them. They are not stored.
- No store submission is performed from this repo.
- On a phone, the logo comes from the photo library or Files. On a TV, it comes from the QR page. A paired phone can also send its gym name and logo from the Remote tab.
- Locked-screen sound on phones depends on notification permission. TVs keep the screen on.
- Expo Go can try the phone clock. It cannot run the TV build.
- Store art is generated. Look at the mark before you upload it.
