# Anthem Gym Timer store listing

Copy for App Store Connect, Google Play, and the Amazon Appstore. The name “Anthem Gym Timer” was not checked for availability.

Bundle id / package, already set for iOS, tvOS, Android, and Fire TV: `com.garrettscales.americana`.

## App Store

| Field | Text | Limit |
| --- | --- | --- |
| Name | Anthem Gym Timer | 30 |
| Subtitle | Interval and round timer | 30 |
| Promotional text | A gym clock for any box or fight gym. CrossFit intervals, martial-arts rounds, and a countdown, with your name and colors on the screen. | 170 |
| Keywords | timer,interval,amrap,emom,tabata,boxing,bjj,mma,rounds,gym,wod,countdown | 100 |
| Category | Health & Fitness | primary |
| Secondary category | Sports | optional |

### Description

Anthem Gym Timer is a gym clock for intervals, rounds, and countdowns. It is built for any gym. The default look is dark and high contrast. Put your own gym name, colors, and logo on the screen. That branding stays on the device. On Apple TV and Fire TV, scan the code on Brand with a phone on the same Wi-Fi to send a logo. That transfer stays on the local network.

CrossFit-style modes: For Time with an optional cap, AMRAP, EMOM, Tabata, and intervals you set yourself. Every mode can start with a lead-in, including zero.

Martial-arts rounds: BJJ, boxing, MMA, and Muay Thai, plus round lengths you save. A separate countdown takes hours, minutes, and seconds, with quick adds and warning marks at one minute, thirty seconds, ten seconds, and the last three seconds.

The digits stay large in portrait and landscape. Work, rest, lead-in, and warning each have their own color. Tap to pause. The phone stays awake while the clock runs, and local notifications can chime if the screen locks.

The same timer runs on iPhone, Apple TV, and Fire TV. On a TV, the remote starts and pauses, skips time, and resets. There is no account and no tracking.

### Age rating answers

Answer none or no for every content question. The app shows a clock. It does not depict fighting, and gyms do not publish content to other people.

| Question | Answer |
| --- | --- |
| Cartoon or fantasy violence | None |
| Realistic violence | None |
| Sexual content or nudity | None |
| Profanity or crude humor | None |
| Alcohol, tobacco, or drug use | None |
| Mature or suggestive themes | None |
| Horror or fear themes | None |
| Medical or treatment information | None |
| Gambling, simulated gambling, or contests | None |
| Unrestricted web access | No |
| User-generated content shared with other people | No. A gym name and logo are stored on that device only. A phone can pass a logo to a TV on the same Wi-Fi. |
| Advertising | No |
| Made for Kids | No |

Expected rating: 4+.

### App Privacy

Data not collected. Photos are used only to pick a logo and are not linked to an identity or used for tracking. Notifications are local. Apple Watch code pairing sends the clock and timer commands through Supabase Realtime only long enough to deliver them. They are not stored, not tied to an account, and not used for tracking. The direct Apple TV 4K link stays on the local network.

Phone remote (Settings → Remote on the TV, Remote tab on the phone) follows the same rule. On the same Wi-Fi the phone talks straight to the TV. Otherwise, or when the code is typed, the clock (time, phase, round, timer and preset names, phase color), the TV's local network address, and the commands go through Supabase Realtime and are discarded once delivered. Pairing stores a random pairing ID and key on both devices, plus the phone type ("iPhone" or "Android phone") on the TV. Every message after pairing is signed with that key. Nothing is linked to an identity, nothing is used for tracking, and nothing is collected by the developer, so the answers stay "Data not collected". The phone does not request camera access: the phone's own camera app scans the QR code and opens the app.

Google Play Data safety: same answers. No data collected or shared. Data in transit through the relay is encrypted (TLS to Supabase) and is not stored.

## Amazon Appstore

**Title:** Anthem Gym Timer

**Short description:** Gym interval and round timer. CrossFit clocks, fight rounds, and countdown, with your gym’s colors on the screen.

**Long description:**

Anthem Gym Timer is a gym clock for any box or fight gym. Run For Time, AMRAP, EMOM, Tabata, and custom intervals. Run BJJ, boxing, MMA, and Muay Thai rounds, or save your own. Start a countdown with warning marks.

The clock is large and high contrast. Work and rest use different colors. Your gym name, colors, and logo stay on the Fire TV or phone you set them on. On Fire TV, scan the code on Brand with a phone on the same Wi-Fi to send a logo. That stays on the local network. Anthem Gym Timer has no account, no analytics, and no data upload.

On Fire TV, the remote starts and pauses the clock, moves by ten seconds or by round, and resets after a confirm.

**Category:** Health & Fitness

**Content rating:** All ages. No violence, sexual content, language, substances, gambling, or user-to-user sharing. The app is a timer.

**Privacy policy URL:** the deployed `site/privacy.html` address.

**Support contact:** scalesjg@gmail.com

## Google Play

One app bundle covers phones and Android TV. Play Console for `com.garrettscales.americana` uses the same release track and artifacts as the mobile app, so do not upload a second TV-only bundle.

**Build:** `eas build --profile production-google-play --platform android`

**Title:** Anthem Gym Timer

**Short description (80):** Gym interval and round timer for phones and Android TV.

**Full description:** Use the App Store description above. On a phone, tap to pause. On Android TV, the remote starts and pauses, skips time, and resets. There is no account and no tracking.

`production-google-play` sets `EXPO_TV=1` and `EXPO_KEEP_ADAPTIVE_ICON=1`. That prebuild keeps `android.intent.category.LAUNCHER`, adds `android.intent.category.LEANBACK_LAUNCHER`, and sets `android.hardware.touchscreen`, `android.hardware.faketouch`, and `android.software.leanback` to `required="false"`. `androidTVRequired` is left unset, so leanback is not required and phones stay eligible. The TV home row uses `android:banner` (`assets/tv/android-tv-banner.png`, 320×180). The phone launcher stays `@mipmap/ic_launcher`. Without `EXPO_KEEP_ADAPTIVE_ICON`, config-tv would point `android:icon` at the square Fire TV drawable (`assets/tv/android-tv-icon.png`).

Do not upload `production-android-apk` or `production-firetv` to Play. Those profiles still build APKs, for sideload and the Amazon Appstore. There is no `eas submit` profile for Play.
