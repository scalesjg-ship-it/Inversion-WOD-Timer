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

Anthem Gym Timer is a gym clock for intervals, rounds, and countdowns. It is built for any gym. The default look is dark and high contrast. Put your own gym name, colors, and logo on the screen. That branding stays on the device. On a TV, type the gym name under Settings → Brand, and set templates, accent, digit, and background colors. On Apple TV, Android TV, and Fire OS, open Settings → Logo and scan the code with a phone on the same Wi-Fi to send a logo. That transfer stays on the local network. On Vega OS 2.0, the same Logo QR opens a hosted page on the phone over the internet and delivers the photo to that TV.

CrossFit-style modes: For Time with an optional cap, AMRAP, EMOM, Tabata, and intervals you set yourself. Every mode can start with a lead-in, including zero.

Martial-arts rounds: BJJ, boxing, MMA, and Muay Thai, plus round lengths you save. A separate countdown takes hours, minutes, and seconds, with quick adds and warning marks at one minute, thirty seconds, ten seconds, and the last three seconds.

The digits stay large in portrait and landscape. Work, rest, lead-in, and warning each have their own color. Tap to pause. The phone stays awake while the clock runs, and local notifications can chime if the screen locks.

Anthem Gym Timer runs on iPhone, iPad, Apple TV, Android TV, Fire OS, and Vega OS 2.0. Each TV keeps its own clock until a phone or Apple Watch is paired. A paired phone can start, pause, skip time, and reset that TV, and can send the phone’s gym name and logo, over Wi-Fi or a 6-digit code. Vega OS 2.0 uses the cloud relay. An Apple Watch can start, pause, resume, and reset an Apple TV on the same Wi-Fi, or any of those TVs with a 6-digit code. On a TV, the remote starts and pauses, skips time, and resets. There is no account and no tracking.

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
| User-generated content shared with other people | No. A gym name and logo are stored on that device only. A phone can pass a logo to a TV on the same Wi-Fi, or over the internet relay on Vega OS. |
| Advertising | No |
| Made for Kids | No |

Expected rating: 4+.

### App Privacy

Data not collected. Photos are used only to pick a logo and are not linked to an identity or used for tracking. Notifications are local. Apple Watch code pairing on Apple TV HD, Fire TV, Android TV, and Vega OS 2.0 sends the clock and timer commands through Supabase Realtime only long enough to deliver them. They are not stored, not tied to an account, and not used for tracking. The direct Apple TV 4K link stays on the local network.

Phone remote (Settings → Remote on the TV, Remote tab on the phone) follows the same rule. On the same Wi-Fi the phone talks straight to the TV. Otherwise, or when the code is typed, the clock (time, phase, round, timer and preset names, phase color), the TV's local network address, and the commands go through Supabase Realtime and are discarded once delivered. Pairing stores a random pairing ID and key on both devices, plus the phone type ("iPhone" or "Android phone") on the TV. Every message after pairing is signed with that key. Nothing is linked to an identity, nothing is used for tracking, and nothing is collected by the developer, so the answers stay "Data not collected". The phone does not request camera access: the phone's own camera app scans the QR code and opens the app.

Google Play Data safety: same answers. No data collected or shared. Data in transit through the relay is encrypted (TLS to Supabase) and is not stored.

## Amazon Appstore

**Title:** Anthem Gym Timer

**Short description:** Gym interval and round timer. CrossFit clocks, fight rounds, and countdown, with your gym’s colors on the screen.

**Long description:**

Anthem Gym Timer is a gym clock for any box or fight gym. Run For Time, AMRAP, EMOM, Tabata, and custom intervals. Run BJJ, boxing, MMA, and Muay Thai rounds, or save your own. Start a countdown with warning marks.

The clock is large and high contrast. Work and rest use different colors. Your gym name, colors, and logo stay on the Fire TV or phone you set them on. On Fire OS, type the gym name under Settings → Brand, set templates and colors, then open Settings → Logo and scan the code with a phone on the same Wi-Fi to send a logo. That stays on the local network. Vega OS 2.0 uses the same Logo QR over the hosted internet page, because that TV cannot host a Wi-Fi page. A paired phone can run the clock and send its gym name and logo. An Apple Watch can start, pause, resume, and reset the TV after you enter the 6-digit code from Settings → Remote. Anthem Gym Timer has no account, no analytics, and no data upload.

On Fire TV, the remote starts and pauses the clock, moves by ten seconds or by round, and resets after a confirm.

**Category:** Health & Fitness

**Content rating:** All ages. No violence, sexual content, language, substances, gambling, or user-to-user sharing. The app is a timer.

**Privacy policy URL:** the deployed `site/privacy.html` address.

**Support contact:** anthemgymtimer@gmail.com

## Google Play

One app bundle covers phones and Android TV. Play Console for `com.garrettscales.americana` uses the same release track and artifacts as the mobile app, so do not upload a second TV-only bundle.

**Build:** `eas build --profile production-google-play --platform android`

**Title:** Anthem Gym Timer

**Short description (80):** Gym interval and round timer for phones and Android TV.

**Contact email:** anthemgymtimer@gmail.com

**Full description:** Use the App Store description above. On a phone, tap to pause. On Android TV, the remote starts and pauses, skips time, and resets. A paired phone can also run the TV clock and send a gym name and logo. An Apple Watch pairs with a 6-digit code from Settings → Remote. There is no account and no tracking.

`production-google-play` sets `EXPO_TV=1` and `EXPO_KEEP_ADAPTIVE_ICON=1`. That prebuild keeps `android.intent.category.LAUNCHER`, adds `android.intent.category.LEANBACK_LAUNCHER`, and sets `android.hardware.touchscreen`, `android.hardware.faketouch`, and `android.software.leanback` to `required="false"`. `androidTVRequired` is left unset, so leanback is not required and phones stay eligible. The TV home row uses `android:banner` (`assets/tv/android-tv-banner.png`, 320×180). The phone launcher stays `@mipmap/ic_launcher`. Without `EXPO_KEEP_ADAPTIVE_ICON`, config-tv would point `android:icon` at the square Fire TV drawable (`assets/tv/android-tv-icon.png`).

Do not upload `production-android-apk` or `production-firetv` to Play. Those profiles still build APKs, for sideload and the Amazon Appstore. There is no `eas submit` profile for Play.

### Exact alarms

`app.json` requests `SCHEDULE_EXACT_ALARM`. The only code that uses it is `src/audio/cueScheduler.ts`: while a timer the user started is running on a phone, it schedules the upcoming cues (start, rest, warning, 3-2-1, and the final bell) as local notifications with `delivery: 'alarmClock'`, so they still sound when the screen locks or the app is in the background. It keeps at most 60 pending and cancels all of them when the timer pauses, resets, or finishes. TVs never schedule them.

The app never calls `requestExactAlarmPermissionsAsync`. On Android 14 and later, `SCHEDULE_EXACT_ALARM` is denied by default for a new install, so expo-notifications falls back to inexact `setAndAllowWhileIdle` and a locked-screen bell can arrive late. On Android 12 and 13 it is granted at install.

**Play Console declaration** (App content → Exact alarms). Category: **Timer**.

> Anthem Gym Timer is an interval and round timer for gyms (For Time, AMRAP, EMOM, Tabata, intervals, boxing, BJJ, MMA, and Muay Thai rounds, and a countdown). Its core function is to signal the exact second a work period, rest period, or round starts and ends. When the user starts a timer and the phone screen then locks or the app goes to the background, the app schedules local notifications for the upcoming cues: the start of each work and rest period, the warning beeps, the 3-2-1 countdown, and the final bell. Athletes start and stop work on these sounds, so a cue that fires even a few seconds late gives the wrong interval. The alarms exist only while a timer the user started is running. The app keeps at most 60 pending and cancels all of them when the timer is paused, reset, or finished. It does not schedule alarms at any other time, and it does not use them for reminders, marketing, sync, or background work. Notifications are local; nothing is sent to a server.

**`USE_EXACT_ALARM` instead?** Yes, for the Play build, if Play accepts the timer category for this app. Android's guidance and Play's exact alarm policy reserve `USE_EXACT_ALARM` for apps whose core function is an alarm clock, a timer, or calendar event notifications, and an interval timer is that case. It is granted at install and the user cannot revoke it, so locked-screen bells stay on time on Android 14+ without a trip to Settings. `SCHEDULE_EXACT_ALARM` fits apps that can still work when exact alarms are refused. That is how this app behaves today, but only because it never asks for the grant.

Before switching, note:

- `USE_EXACT_ALARM` is a restricted permission. Play reviews the declaration above and can reject the release if it decides exact alarms are not core to the app. The on-screen clock does not need them; only the locked-screen cues do.
- `USE_EXACT_ALARM` exists only on Android 13 (API 33) and later. Keep `SCHEDULE_EXACT_ALARM` with `android:maxSdkVersion="32"` for Android 12 and 12L. `android.permissions` in `app.json` cannot set `maxSdkVersion`, so this needs a small config plugin.
- TVs skip notifications, so the Fire TV APK never schedules an alarm and could drop both permissions. The Play bundle is one binary for phones and Android TV, so it keeps them. The sideload phone APK (`production-android-apk`) schedules alarms like the Play phone build.
- If you keep `SCHEDULE_EXACT_ALARM`, add an in-app prompt that calls `requestExactAlarmPermissionsAsync` before the first locked-screen run on Android 14+. Without it, the permission does almost nothing on current phones.

Check the current wording of Play's "Exact alarm permission" policy in the Play Console Help Center before you submit. It was not readable from this environment when this section was written.
