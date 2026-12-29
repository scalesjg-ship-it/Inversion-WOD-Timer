import * as Haptics from 'expo-haptics';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { router, useFocusEffect, usePreventRemove } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { BackHandler, Platform, Pressable, StyleSheet, Text, TVEventControl, TVFocusGuideView, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useBranding } from '@/src/branding/BrandingProvider';
import { phaseLabelInk, readableDigitColor, screenColors } from '@/src/branding/color';
import { clockEdgeHeight, clockFontFamily } from '@/src/branding/palettes';
import { showsClockBackdrop, showsTvHeaderLogo } from '@/src/branding/watermark';
import type { Branding } from '@/src/branding/types';
import { useResolvedFestiveTheme } from '@/src/branding/useResolvedFestiveTheme';
import { BrandLogo } from '@/src/components/BrandLogo';
import { LiveBeatRing } from '@/src/components/BeatRingView';
import { FestiveBackdrop } from '@/src/components/FestiveBackdrop';
import { CornerLogo, LogoBackdrop } from '@/src/components/LogoBackdrop';
import { TvFocusPressable } from '@/src/components/TvFocus';
import { RoundSummaryCard, RoundTapBar } from '@/src/components/RoundCounter';
import { BigButton } from '@/src/components/ui';
import { usePreferences } from '@/src/preferences/PreferencesProvider';
import { usePhoneTimerReview } from '@/src/review/usePhoneTimerReview';
import { useTimerSession } from '@/src/session/TimerSession';
import { chrome } from '@/src/theme/chrome';
import { TRANSPORT_MAX_WIDTH, centeredInset } from '@/src/theme/layout';
import {
  activeMode,
  formatSnapshot,
  nextPartLabel,
  partLabel,
  roundLabel,
  snapshotPhaseLabel,
  warningAnnounceSeconds,
} from '@/src/timer/labels';
import {
  canCount,
  countsRounds,
  liveRoundLine,
  recentSplits,
  showsSplits,
  shouldResetRounds,
  summarize,
  workoutMs,
} from '@/src/timer/roundCounter';
import { formatSeconds } from '@/src/timer/format';
import { configForPart } from '@/src/timer/engine';
import { timerScreenTint } from '@/src/timer/screenTint';
import { useTimer } from '@/src/timer/useTimer';
import type { Phase } from '@/src/timer/types';
import { applyClockZoom, displayedClockZoom, showsClockZoom, stepClockZoom } from '@/src/tv/clockZoom';
import { clockStatusHint } from '@/src/tv/copy';
import { fitClock, fitTvStyle, isTenFootLayout, scaleTvStyle, tvClockChrome, tvSafeBox, tvSafeInset, tvScale, tvScaled } from '@/src/tv/layout';
import { tvAppleTimerFrame } from '@/src/tv/timerFrame';
import { claimPress, type PressClaim } from '@/src/tv/pressClaim';
import type { RemoteCommand } from '@/src/tv/remoteMap';
import {
  RESET_CONFIRM,
  backStep,
  focusAfterResetPrompt,
  showsTimerScreenBack,
  transportNeighbor,
  transportPress,
  tvTransportButtons,
  type TransportRole,
} from '@/src/tv/timerTransport';
import { useRemoteCommands } from '@/src/tv/useRemoteCommands';
import { useTvFocusTag } from '@/src/tv/useTvFocusTag';
import type { RemoteClockAction } from '@/src/remote/commands';
import { REMOTE_SEEK_SECONDS } from '@/src/remote/protocol';
import { useRemoteLinkContext } from '@/src/remote/RemoteLinkProvider';
import { watchDirectLinkEnabled } from '@/src/watch/gate';

const KEEP_AWAKE = 'americana-timer';
const FocusGuide = TVFocusGuideView ?? View;

/** A new session (for example a preset sent from a phone) remounts the clock with that setup. */
export default function TimerRoute() {
  const { run } = useTimerSession();
  return <TimerScreen key={run} />;
}

function TimerScreen() {
  const { session, rounds, restoredEngine, rememberEngine, dismissActiveWorkout } = useTimerSession();
  const { branding } = useBranding();
  const { preferences, update: updatePreferences } = usePreferences();
  const festiveTheme = useResolvedFestiveTheme();
  const [config] = useState(session.config);
  const [label] = useState(session.label);
  const [bootEngine] = useState(() =>
    restoredEngine && restoredEngine.status !== 'idle' ? restoredEngine : null,
  );
  const timer = useTimer(config, {
    autoStart: bootEngine == null,
    initialState: bootEngine,
    onEngineChange: rememberEngine,
    gymName: branding.gymName,
    voiceCountdown: preferences.voiceCountdown,
  });
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [frame, setFrame] = useState({ width: 0, height: 0 });
  const landscape = width > height;
  const tv = Platform.isTV === true;
  const showBack = showsTimerScreenBack(tv);
  const tenFoot = isTenFootLayout(width, height, tv, Platform.OS !== 'web');
  const overscan = tvSafeInset(tenFoot);
  const box = tvSafeBox(tv, width, height);
  const typeScale = tv ? tvScale(width, height) : 1;
  const safe = tv
    ? {
        top: Math.max(insets.top, box.vertical),
        right: Math.max(insets.right, box.horizontal),
        bottom: Math.max(insets.bottom, box.vertical),
        left: Math.max(insets.left, box.horizontal),
      }
    : {
        top: Math.max(insets.top, overscan),
        right: Math.max(insets.right, overscan),
        bottom: Math.max(insets.bottom, overscan),
        left: Math.max(insets.left, overscan),
      };
  const [faceBox, setFaceBox] = useState({ width: 0, height: 0 });
  const [controlsHeld, setControlsHeld] = useState(false);
  const controlsVisible = tv ? true : tenFoot ? controlsHeld : true;
  const [confirmKind, setConfirmKind] = useState<null | 'reset'>(null);
  const [preferPrimary, setPreferPrimary] = useState(true);
  const [preferReset, setPreferReset] = useState(false);
  const [preferDialog, setPreferDialog] = useState(false);
  const [primaryTag, onPrimaryHost] = useTvFocusTag();
  const [primaryNode, setPrimaryNode] = useState<ComponentRef<typeof Pressable> | null>(null);
  const [stopTag, onStopHost] = useTvFocusTag();
  const [resetTag, onResetHost] = useTvFocusTag();
  const [zoomOutTag, onZoomOutHost] = useTvFocusTag();
  const [zoomInTag, onZoomInHost] = useTvFocusTag();
  // Set by the + / - buttons so the clock resizes on the next render, without waiting on the saved preference.
  const [liveClockZoom, setLiveClockZoom] = useState<number | null>(null);
  const clockZoom = displayedClockZoom(liveClockZoom, preferences.clockZoom);
  const changeClockZoom = (direction: -1 | 1) => {
    const next = stepClockZoom(clockZoom, direction);
    setLiveClockZoom(next);
    void updatePreferences({ clockZoom: next });
  };
  const appleTv = watchDirectLinkEnabled({ os: Platform.OS, tv });
  const [confirmResetTag, onConfirmResetHost] = useTvFocusTag();
  const [confirmCancelTag, onConfirmCancelHost] = useTvFocusTag();
  const confirmKindRef = useRef(confirmKind);
  const pressClaim = useRef<PressClaim | null>(null);
  const leaveArmed = useRef(false);
  const pendingExit = useRef(false);
  const handleMenuRef = useRef<(finish?: () => void) => void>(() => {});
  const palette = screenColors(branding);
  const phaseColor = phaseInk(timer.snapshot.phase, branding, timer.snapshot.warningActive);
  const screenTint = timerScreenTint({
    phase: timer.snapshot.phase,
    remainingInPhaseMs: timer.snapshot.remainingInPhaseMs,
    paused: timer.snapshot.paused,
    running: timer.snapshot.running,
  });
  const digits = palette.digits;
  const clockText = formatSnapshot(timer.snapshot, config);
  // Multi-part: the clock follows the current part. AMRAP and For Time parts
  // count rounds; the rest between parts does not.
  const clockMode = activeMode(timer.snapshot, config);
  // At the finish, activeMode reports the workout as multi. Counting follows the
  // part that just ended, which is still an AMRAP or For Time.
  const partMode = configForPart(config, timer.snapshot.part).mode;
  const phaseWord = snapshotPhaseLabel(timer.snapshot, config);
  const partLine = partLabel(timer.snapshot);
  const nextLine = nextPartLabel(timer.snapshot);
  const counting = countsRounds(partMode) && timer.snapshot.betweenParts !== true;
  const phase = timer.snapshot.phase;
  const finished = phase === 'finished';
  usePhoneTimerReview(Platform.OS === 'ios' && !tv, timer.snapshot.running, phase);
  const workNow = workoutMs(timer.snapshot, config);
  const roundsShown = counting && phase !== 'idle' && phase !== 'leadIn';
  const countOpen = counting && canCount(phase, partMode);
  const summary = counting && finished ? summarize(rounds.counter, workNow) : null;
  const countLine = !roundsShown
    ? null
    : summary
      ? summary.headline
      : liveRoundLine(rounds.counter, workNow, partMode);
  const splitStrip = roundsShown && !finished && showsSplits(partMode) ? recentSplits(rounds.counter, tv ? 6 : 3) : [];
  const partSeconds = configForPart(config, timer.snapshot.part).workSeconds;
  const finishTimeText = partMode === 'forTime' ? `Time ${clockText}` : `AMRAP ${formatSeconds(partSeconds)}`;
  // The phone's Hide applies to this finish only. A new finish has a new key.
  const summaryKey = `${rounds.counter.marks.length}.${rounds.counter.reps ?? 0}.${workNow}`;
  const [hiddenSummary, setHiddenSummary] = useState<string | null>(null);
  const [controlsHeight, setControlsHeight] = useState(0);
  const summaryVisible = summary !== null && (tv || hiddenSummary !== summaryKey);
  const side = Math.max(safe.left, safe.right, 16);
  const headerLogo = showsTvHeaderLogo(tv, Boolean(branding.logoUri), branding.logoPlacement);
  const clockChrome = tvClockChrome(height, headerLogo);
  const brandHeight = tv ? clockChrome.logo + (clockChrome.logo > 0 ? 8 : 0) + clockChrome.name + 16 : 0;
  const headerBlock = tv ? safe.top + brandHeight : 0;
  const faceReady = tv && faceBox.height > 0 && faceBox.width > 0;

  useEffect(() => {
    if (!timer.snapshot.running) return undefined;
    void activateKeepAwakeAsync(KEEP_AWAKE).catch(() => undefined);
    return () => {
      void deactivateKeepAwake(KEEP_AWAKE).catch(() => undefined);
    };
  }, [timer.snapshot.running]);

  // Preferred focus has to stay through the first focus pass or Back takes it.
  // onFocus clears it once Pause/Resume actually has focus. The timeout covers a
  // press that sets the flag while that button is already focused, so a later
  // clock tick does not pull the remote back.
  useEffect(() => {
    if (!preferPrimary) return undefined;
    const id = setTimeout(() => setPreferPrimary(false), 600);
    return () => clearTimeout(id);
  }, [preferPrimary]);

  useEffect(() => {
    if (!preferReset) return undefined;
    const id = setTimeout(() => setPreferReset(false), 600);
    return () => clearTimeout(id);
  }, [preferReset]);

  useEffect(() => {
    if (!preferDialog) return undefined;
    const id = requestAnimationFrame(() => setPreferDialog(false));
    return () => cancelAnimationFrame(id);
  }, [preferDialog]);

  const onClock = () => {
    if (tv || confirmKindRef.current) return;
    if (timer.snapshot.running || timer.snapshot.paused) timer.toggle();
  };

  const clearConfirm = () => {
    confirmKindRef.current = null;
    setConfirmKind(null);
    setPreferDialog(false);
  };

  /** No and Back. The clock was not paused by the question, so it stays as it was. */
  const declineReset = () => {
    clearConfirm();
    setPreferPrimary(false);
    setPreferReset(focusAfterResetPrompt() === 'reset');
  };

  /** Count one round. The first contact counts; a bounce inside the gap does not. */
  const tapRound = () => {
    const snap = timer.readSnapshot();
    const counted = rounds.countRound(
      workoutMs(snap, config),
      snap.phase,
      configForPart(config, snap.part).mode,
      Date.now(),
    );
    if (!tv) {
      void Haptics.impactAsync(counted ? Haptics.ImpactFeedbackStyle.Heavy : Haptics.ImpactFeedbackStyle.Light).catch(
        () => undefined,
      );
    }
    return counted;
  };

  const undoLastRound = () => {
    const undone = rounds.undoRound();
    if (undone && !tv) void Haptics.selectionAsync().catch(() => undefined);
    return undone;
  };

  const acceptReset = () => {
    // Reset starts a new attempt, so the count goes with it.
    if (shouldResetRounds('reset', timer.readSnapshot().phase)) rounds.resetCounter();
    timer.resetTimer();
    dismissActiveWorkout();
    clearConfirm();
    setPreferReset(false);
    setPreferPrimary(true);
  };

  const beginAttempt = (at?: number) => {
    if (shouldResetRounds('start', timer.readSnapshot().phase)) rounds.resetCounter();
    timer.startTimer(at);
  };

  const afterClockMove = (beforeWorkoutMs: number) => {
    const after = workoutMs(timer.readSnapshot(), config);
    if (after < beforeWorkoutMs) rounds.trimTo(after);
  };

  const askReset = () => {
    setPreferPrimary(false);
    setPreferReset(false);
    setPreferDialog(true);
    confirmKindRef.current = 'reset';
    setConfirmKind('reset');
    setControlsHeld(true);
  };

  const claim = (kind: 'select' | 'menu') => acceptPress(kind, pressClaim);

  const pauseOnResume = () => {
    timer.pauseTimer();
    setPreferPrimary(true);
  };

  const exitTimer = () => {
    dismissActiveWorkout();
    if (router.canGoBack()) router.back();
    else {
      pendingExit.current = false;
      router.navigate('/');
    }
  };

  const onTvBackRef = useRef(() => {});
  useEffect(() => {
    handleMenuRef.current = (finish) => {
      const accepted = claim('menu');
      if (!accepted) {
        if (pendingExit.current && finish) {
          pendingExit.current = false;
          finish();
        }
        return;
      }
      const snap = timer.readSnapshot();
      const step = backStep({
        running: snap.running,
        paused: snap.paused,
        confirming: confirmKindRef.current !== null,
        leaveArmed: leaveArmed.current,
      });
      switch (step) {
        case 'dismiss':
          declineReset();
          return;
        case 'pause':
          pauseOnResume();
          leaveArmed.current = true;
          return;
        case 'stay':
          setPreferPrimary(true);
          leaveArmed.current = true;
          return;
        case 'exit':
          if (finish) finish();
          else {
            pendingExit.current = true;
            exitTimer();
          }
          return;
        default: {
          const unexpected: never = step;
          return unexpected;
        }
      }
    };
    onTvBackRef.current = () => {
      handleMenuRef.current();
    };
  });

  usePreventRemove(tv, ({ repeat }) => {
    handleMenuRef.current(repeat);
  });

  useFocusEffect(
    useCallback(() => {
      if (!tv) return undefined;
      // Without this, tvOS still pops the stack on Menu after JavaScript pauses.
      TVEventControl?.enableTVMenuKey();
      const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        onTvBackRef.current();
        return true;
      });
      return () => {
        subscription.remove();
        TVEventControl?.disableTVMenuKey();
      };
    }, [tv]),
  );

  useFocusEffect(
    useCallback(() => {
      if (tv) return undefined;
      const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        dismissActiveWorkout();
        return false;
      });
      return () => {
        subscription.remove();
      };
    }, [dismissActiveWorkout, tv]),
  );

  const onRemote = (command: RemoteCommand) => {
    switch (command.type) {
      case 'toggle':
        leaveArmed.current = false;
        timer.toggle();
        break;
      case 'confirmReset':
        askReset();
        break;
      case 'dismissConfirm':
        declineReset();
        break;
      case 'seek':
        {
          const before = workoutMs(timer.readSnapshot(), config);
          timer.seekTimer(command.seconds);
          afterClockMove(before);
        }
        break;
      case 'stepRound':
        {
          const before = workoutMs(timer.readSnapshot(), config);
          timer.stepRoundTimer(command.direction);
          afterClockMove(before);
        }
        break;
      case 'showControls':
        setControlsHeld(true);
        break;
      case 'hideControls':
        setControlsHeld(false);
        clearConfirm();
        break;
      case 'pause': {
        if (!claim('select')) break;
        const snap = timer.readSnapshot();
        if (!snap.running) break;
        pauseOnResume();
        leaveArmed.current = false;
        break;
      }
      case 'menu':
        onTvBackRef.current();
        break;
      case 'exit':
        if (tv) onTvBackRef.current();
        else {
          dismissActiveWorkout();
          router.navigate('/');
        }
        break;
      case 'countRound':
        tapRound();
        break;
      case 'undoRound':
        undoLastRound();
        break;
      case 'ignore':
        break;
      default: {
        const exhaustive: never = command;
        return exhaustive;
      }
    }
  };

  useRemoteCommands(
    {
      mode: clockMode,
      controlsVisible,
      confirmOpen: confirmKind !== null,
      stableControls: tv,
      running: tv && timer.snapshot.running,
      countsRounds: counting,
    },
    onRemote,
  );

  // Watch and phone commands call the same timer functions as Select and the
  // remote's arrows. leaveArmed stays clear, so hardware Back still follows backStep.
  const remoteLink = useRemoteLinkContext();
  const onRemoteAction = (action: RemoteClockAction, at?: number): boolean | void => {
      if (action === 'ignore') return false;
      // Counting does not touch the clock, so it neither clears leaveArmed nor closes the confirm.
      if (action === 'countRound') return tapRound();
      if (action === 'undoRound') return undoLastRound();
      leaveArmed.current = false;
      if (action === 'reset') {
        // A watch or phone has no Yes or No on the TV. It resets the clock directly.
        acceptReset();
        return;
      }
      if (confirmKindRef.current) clearConfirm();
      switch (action) {
        case 'start':
          beginAttempt(at);
          return;
        case 'pause':
          timer.pauseTimer(at);
          setPreferPrimary(true);
          return;
        case 'resume':
          // start() on a paused clock keeps the elapsed time and runs from `at`.
          // A finished clock treats start as Go again, which clears the count.
          if (timer.readSnapshot().phase === 'finished') beginAttempt(at);
          else timer.startTimer(at);
          setPreferPrimary(true);
          return;
        case 'seekBack':
          {
            const before = workoutMs(timer.readSnapshot(), config);
            timer.seekTimer(-REMOTE_SEEK_SECONDS, at);
            afterClockMove(before);
          }
          return;
        case 'seekForward':
          timer.seekTimer(REMOTE_SEEK_SECONDS, at);
          return;
        case 'previousRound':
          {
            const before = workoutMs(timer.readSnapshot(), config);
            timer.stepRoundTimer(-1, at);
            afterClockMove(before);
          }
          return;
        case 'nextRound':
          timer.stepRoundTimer(1, at);
          return;
        default: {
          const unexpected: never = action;
          return unexpected;
        }
      }
  };
  const remoteTimer = useRef(timer);
  const remoteConfig = useRef(config);
  const onRemoteAdopt = (elapsedMs: number, running: boolean, at: number): boolean => {
    leaveArmed.current = false;
    if (confirmKindRef.current) clearConfirm();
    return timer.adoptTimer(elapsedMs, running, at);
  };
  const remoteAction = useRef(onRemoteAction);
  const remoteAdopt = useRef(onRemoteAdopt);
  const roundExtras = counting
    ? { canCount: countOpen, counted: rounds.counter.marks.length, reps: rounds.counter.reps, text: countLine ?? '' }
    : undefined;
  const remoteExtras = useRef({ color: phaseColor, label, rounds: roundExtras });
  const remoteReps = useRef<(reps: number) => boolean>(() => false);
  useEffect(() => {
    remoteTimer.current = timer;
    remoteConfig.current = config;
    remoteAction.current = onRemoteAction;
    remoteAdopt.current = onRemoteAdopt;
    remoteExtras.current = { color: phaseColor, label, rounds: roundExtras };
    remoteReps.current = (reps: number) => {
      // Reps belong to a workout that has started.
      if (!counting || !roundsShown) return false;
      rounds.setReps(reps > 0 ? reps : null);
      return true;
    };
  });
  const { bindTimer, publishNow } = remoteLink;
  useEffect(() => {
    if (!tv) return undefined;
    bindTimer({
      readSnapshot: () => remoteTimer.current.readSnapshot(),
      readConfig: () => remoteConfig.current,
      readExtras: () => remoteExtras.current,
      onAction: (action, at) => remoteAction.current(action, at),
      onAdopt: (elapsedMs, running, at) => remoteAdopt.current(elapsedMs, running, at),
      onReps: (reps) => remoteReps.current(reps),
    });
    publishNow();
    return () => bindTimer(null);
  }, [bindTimer, publishNow, tv]);
  useEffect(() => {
    if (!tv) return;
    publishNow();
  }, [publishNow, timer.snapshot.phase, timer.snapshot.round, timer.snapshot.running, timer.snapshot.paused, tv]);
  // A counted round reaches a phone right away, not on the next clock tick.
  useEffect(() => {
    if (!tv) return;
    publishNow();
  }, [publishNow, rounds.counter, tv]);

  // Each part counts on its own. Moving into the next part, or into the rest
  // between parts, clears the count from the part that just ended.
  // Leaving the finish by seeking stays on this part and keeps the rounds.
  const partKey = `${timer.snapshot.part ?? -1}:${timer.snapshot.betweenParts === true ? 'between' : 'part'}`;
  const lastPartKey = useRef<string | null>(null);
  useEffect(() => {
    if (lastPartKey.current !== null && lastPartKey.current !== partKey) rounds.resetCounter();
    lastPartKey.current = partKey;
  }, [partKey, rounds]);

  const transport = tvTransportButtons({
    phase: timer.snapshot.phase,
    running: timer.snapshot.running,
    paused: timer.snapshot.paused,
    mode: clockMode,
    morePartsAfter: timer.snapshot.nextPartName != null,
  });
  const transportRoles = transport.map((button) => button.role);
  const zoomVisible = showsClockZoom(tv, timer.snapshot.phase, timer.snapshot.running, timer.snapshot.paused);
  const lastTransportRole = transportRoles[transportRoles.length - 1] ?? 'primary';
  const appleFrame = appleTv
    ? tvAppleTimerFrame({
        screenWidth: width,
        screenHeight: height,
        safeBottom: safe.bottom,
        safeHorizontal: Math.max(safe.left, safe.right),
        buttonCount: transport.length + (zoomVisible ? 2 : 0),
        linkStatus: false,
        warning: timer.snapshot.warningActive,
        paused: timer.snapshot.paused,
      })
    : null;
  // The count line and the split strip sit under the clock, so the clock gives them room.
  const roundReserve = !roundsShown ? 0 : tv ? Math.round((64 + (splitStrip.length > 0 ? 40 : 0)) * typeScale) : 0;
  // Multi-part adds "Part 2 of 3" and "Next: …" under the clock.
  const partReserve = partLine ? (tv ? Math.round((46 + 36) * typeScale) : 43) : 0;
  // Phone portrait with the +1 bar: the clock centers in the space above the
  // button block instead of the whole screen, so the count and splits under
  // it are never covered.
  const liftClock = counting && !tv && !landscape && controlsHeight > 0;
  const faceBottom = liftClock ? controlsHeight + safe.bottom + 8 : 0;
  const metaReserve = (appleFrame ? appleFrame.metaBlock : 150) + roundReserve + (tv ? partReserve : 0);
  const clockInset = tv
    ? faceReady
      ? clockChrome.phase + 16 + metaReserve
      : headerBlock + (appleFrame ? appleFrame.faceBottom : safe.bottom) + clockChrome.phase + (appleFrame ? metaReserve + 20 : 170)
    : liftClock
      ? safe.top + 58 + 36 + 150
      : safe.top + safe.bottom + 58 + 36 + 96 + (landscape ? 16 : 80) + partReserve;
  const fittedClock = fitClock({
    text: clockText,
    screenWidth: faceReady ? faceBox.width : width,
    screenHeight: faceReady ? faceBox.height : height - faceBottom,
    tenFoot,
    fillFrame: tv,
    horizontalInset: side * 2,
    verticalInset: clockInset,
  });
  const clock = tv
    ? applyClockZoom(
        fittedClock,
        clockZoom,
        clockText,
        (faceReady ? faceBox.height : height - faceBottom) - clockInset,
      )
    : fittedClock;
  const labelGap = tv ? 8 : 10 - Math.round(clock.fontSize * 0.22);

  const tagFor = (role: TransportRole) => {
    switch (role) {
      case 'primary':
        return primaryTag;
      case 'stop':
        return stopTag;
      case 'reset':
        return resetTag;
      default: {
        const unexpected: never = role;
        return unexpected;
      }
    }
  };

  const hostFor = (role: TransportRole) => {
    switch (role) {
      case 'primary':
        return onPrimaryHost;
      case 'stop':
        return onStopHost;
      case 'reset':
        return onResetHost;
      default: {
        const unexpected: never = role;
        return unexpected;
      }
    }
  };

  const pressTransport = (role: TransportRole) => {
    if (!claim('select')) return;
    const snap = timer.readSnapshot();
    leaveArmed.current = false;
    const action = transportPress(role, { running: snap.running, phase: snap.phase });
    switch (action) {
      case 'pause':
        if ((Platform.OS as string) === 'kepler') timer.pauseTimer();
        else pauseOnResume();
        return;
      case 'resume':
        timer.toggle();
        if ((Platform.OS as string) !== 'kepler') setPreferPrimary(true);
        return;
      case 'start':
        beginAttempt();
        return;
      case 'finish':
        timer.completeTimer();
        setPreferPrimary(true);
        return;
      case 'ask-reset':
        askReset();
        return;
      default: {
        const unexpected: never = action;
        return unexpected;
      }
    }
  };

  const transportButtons = (
    <>
      {transport.map((button) => (
        <BigButton
          key={button.role}
          label={button.label}
          color={digits}
          variant={button.variant}
          testID={button.testID}
          tvMetrics={appleFrame?.button}
          onPress={() => pressTransport(button.role)}
          onHost={(node) => {
            hostFor(button.role)(node);
            if (button.role !== 'primary') return;
            setPrimaryNode((current) => (current === node ? current : node));
          }}
          focusable={confirmKind === null}
          hasTVPreferredFocus={
            confirmKind === null &&
            (button.role === 'primary' ? preferPrimary : button.role === 'reset' ? preferReset : false)
          }
          onFocus={
            button.role === 'primary'
              ? () => setPreferPrimary(false)
              : button.role === 'reset'
                ? () => setPreferReset(false)
                : undefined
          }
          focusLeft={tagFor(transportNeighbor(transportRoles, button.role, -1))}
          focusRight={
            zoomVisible && button.role === lastTransportRole
              ? zoomOutTag
              : tagFor(transportNeighbor(transportRoles, button.role, 1))
          }
          focusUp={null}
        />
      ))}
      {zoomVisible ? (
        <>
          <TvFocusPressable
            accent={digits}
            accessibilityRole="button"
            accessibilityLabel="Zoom clock out"
            testID="timer-zoom-out"
            onHost={onZoomOutHost}
            focusable={confirmKind === null}
            focusLeft={tagFor(lastTransportRole)}
            focusRight={zoomInTag}
            focusUp={null}
            onPress={() => changeClockZoom(-1)}
            style={{
              minHeight: appleFrame?.button.minHeight ?? Math.round(72 * typeScale),
              minWidth: appleFrame ? Math.round(appleFrame.button.minWidth * 0.42) : Math.round(96 * typeScale),
              borderRadius: appleFrame?.button.radius ?? 18,
              borderWidth: 1,
              borderColor: digits,
              alignItems: 'center',
              justifyContent: 'center',
              paddingHorizontal: 12,
            }}
          >
            <Text style={{ color: digits, fontFamily: 'Oswald', fontSize: appleFrame?.button.fontSize ?? Math.round(32 * typeScale) }}>−</Text>
          </TvFocusPressable>
          <TvFocusPressable
            accent={digits}
            accessibilityRole="button"
            accessibilityLabel="Zoom clock in"
            testID="timer-zoom-in"
            onHost={onZoomInHost}
            focusable={confirmKind === null}
            focusLeft={zoomOutTag}
            focusRight={zoomInTag}
            focusUp={null}
            onPress={() => changeClockZoom(1)}
            style={{
              minHeight: appleFrame?.button.minHeight ?? Math.round(72 * typeScale),
              minWidth: appleFrame ? Math.round(appleFrame.button.minWidth * 0.42) : Math.round(96 * typeScale),
              borderRadius: appleFrame?.button.radius ?? 18,
              borderWidth: 1,
              borderColor: digits,
              alignItems: 'center',
              justifyContent: 'center',
              paddingHorizontal: 12,
            }}
          >
            <Text style={{ color: digits, fontFamily: 'Oswald', fontSize: appleFrame?.button.fontSize ?? Math.round(32 * typeScale) }}>+</Text>
          </TvFocusPressable>
        </>
      ) : null}
    </>
  );
  // On Vega OS 2.0 (kepler), wrapping the whole screen in TVFocusGuideView with destinations
  // fights explicit nextFocus* links and snaps focus back to Pause/Resume on timer ticks.
  const useFocusGuideOverlay = tv && (Platform.OS as string) !== 'kepler';
  const Overlay = useFocusGuideOverlay ? FocusGuide : View;
  const overlayDestinations = useMemo(
    () => (confirmKind === null && primaryNode ? [primaryNode] : []),
    [confirmKind, primaryNode],
  );
  const phaseText = phaseLabelInk(phaseColor, branding.digitColor, branding.backgroundColor);
  const attention = readableDigitColor(chrome.gold, branding.backgroundColor);
  const cornerVisible = Boolean(branding.logoUri) && branding.logoPlacement === 'corner';
  const headerSlot = Math.max(cornerVisible ? 108 : 76, safe.left + 64, safe.right + (cornerVisible ? 96 : 64));

  return (
    <View
      style={[styles.root, { backgroundColor: branding.backgroundColor }]}
      testID="screen-timer"
      onLayout={(event) => {
        const next = event.nativeEvent.layout;
        setFrame({ width: next.width, height: next.height });
      }}
    >
      <View style={[styles.edge, { height: clockEdgeHeight(branding.backgroundStyle), backgroundColor: phaseColor }]} />
      <FestiveBackdrop themeId={festiveTheme} width={frame.width} height={frame.height} />
      {showsClockBackdrop(branding.logoPlacement) ? (
        <LogoBackdrop branding={branding} width={frame.width} height={frame.height} insets={safe} />
      ) : null}
      {branding.backgroundStyle === 'vignette' ? (
        <View pointerEvents="none" style={[styles.vignette, tv && { borderWidth: tvScaled(72, width, height) }]} />
      ) : null}
      <View
        pointerEvents="none"
        testID="timer-phase-tint"
        style={[
          styles.wash,
          screenTint.kind === 'none'
            ? { backgroundColor: phaseColor }
            : { backgroundColor: screenTint.color, opacity: screenTint.opacity },
        ]}
      />
      <View
        pointerEvents="box-none"
        onLayout={
          tv
            ? (event) => {
                const next = event.nativeEvent.layout;
                setFaceBox((current) =>
                  current.width === next.width && current.height === next.height ? current : { width: next.width, height: next.height },
                );
              }
            : undefined
        }
        style={[
          styles.face,
          tv && { top: headerBlock, bottom: appleFrame ? appleFrame.faceBottom : safe.bottom },
          faceBottom > 0 && { bottom: faceBottom },
        ]}
      >
        <Pressable
          accessible={false}
          onPress={onClock}
          focusable={false}
          style={styles.clockBlock}
        >
          {/*
            The face is its own accessibility element. The live round line sits
            outside it, so tvOS exposes timer-count and timer-splits instead of
            folding them into the clock button.
          */}
          <View
            accessible
            accessibilityRole="button"
            accessibilityLabel={`${phaseWord}, ${clockText}${partLine ? `, ${partLine}` : ''}${timer.snapshot.paused ? ', Paused' : ''}`}
            testID="timer-face"
            pointerEvents="none"
            collapsable={false}
            style={styles.clockBlock}
          >
          <Text
            style={[
              tv ? styles.phaseFlow : styles.phase,
              tv
                ? {
                    fontSize: clockChrome.phase,
                    lineHeight: clockChrome.phase + 8,
                    width: clock.width,
                  }
                : null,
              { color: phaseText, marginBottom: labelGap, zIndex: 2 },
            ]}
            numberOfLines={1}
            adjustsFontSizeToFit={!tv}
            minimumFontScale={0.7}
            testID="timer-phase"
          >
            {phaseWord}
          </Text>
          <View style={[styles.digitSlot, { width: clock.width, height: clock.lineHeight }]} collapsable={false}>
            {preferences.beatRing ? (
              <LiveBeatRing
                width={clock.width}
                height={clock.lineHeight}
                maxWidth={width}
                maxHeight={height}
                variant={preferences.beatRingStyle}
                sensitivity={preferences.beatRingSensitivity}
                color={branding.uiColor}
              />
            ) : null}
            <Text
              style={[
                styles.clock,
                {
                  color: digits,
                  fontFamily: clockFontFamily(branding.clockWeight),
                  fontSize: clock.fontSize,
                  lineHeight: clock.lineHeight,
                  width: clock.width,
                  zIndex: 1,
                },
              ]}
              numberOfLines={1}
              adjustsFontSizeToFit={!tv}
              minimumFontScale={0.35}
              allowFontScaling={!tv}
              // Remount when the zoom changes size so TV text redraws at the new size immediately.
              key={`clock-${clock.fontSize}`}
              testID="timer-clock"
            >
              {clockText}
            </Text>
          </View>
          </View>
          <View pointerEvents={tv ? 'box-none' : 'none'} style={[tv ? styles.metaFlow : styles.meta, { marginTop: labelGap }]}>
            <Text style={[styles.round, tv && scaleTvStyle(roundTv, typeScale), { color: palette.text }]} testID="timer-round">
              {roundLabel(timer.snapshot, config)}
            </Text>
            <Text style={[styles.label, tv && scaleTvStyle(labelTv, typeScale), { color: palette.muted }]}>{label}</Text>
            {partLine ? (
              <Text
                style={[styles.part, tv && scaleTvStyle(partTv, typeScale), { color: palette.text }]}
                numberOfLines={1}
                testID="timer-part"
              >
                {partLine}
              </Text>
            ) : null}
            {nextLine ? (
              <Text
                style={[styles.next, tv && scaleTvStyle(nextTv, typeScale), { color: palette.muted }]}
                numberOfLines={1}
                testID="timer-next-part"
              >
                {nextLine}
              </Text>
            ) : null}
            {countLine && !summaryVisible ? (
              <View
                accessible
                accessibilityRole="text"
                accessibilityLabel={countLine}
                testID="timer-count"
                collapsable={false}
                focusable={false}
                pointerEvents="none"
              >
                <Text
                  style={[styles.count, tv && scaleTvStyle(countTv, typeScale), { color: phaseText }]}
                  numberOfLines={1}
                  accessible={false}
                >
                  {countLine}
                </Text>
              </View>
            ) : null}
            {splitStrip.length > 0 ? (
              <View
                accessible
                accessibilityRole="text"
                accessibilityLabel={splitStrip.map((split) => `R${split.round} ${split.text}`).join('   ')}
                testID="timer-splits"
                collapsable={false}
                focusable={false}
                pointerEvents="none"
              >
                <Text
                  style={[styles.splits, tv && scaleTvStyle(splitsTv, typeScale), { color: palette.muted }]}
                  numberOfLines={1}
                  accessible={false}
                >
                  {splitStrip.map((split) => `R${split.round} ${split.text}`).join('   ')}
                </Text>
              </View>
            ) : null}
            {timer.snapshot.warningActive ? (
              <Text style={[styles.warning, tv && fitTvStyle(styles.warning, width, height), { color: attention }]} testID="timer-warning">
                Last {warningAnnounceSeconds(config, timer.snapshot.part)} seconds
              </Text>
            ) : null}
            {timer.snapshot.paused ? (
              <Text style={[styles.paused, tv && fitTvStyle(styles.paused, width, height), { color: attention }]} testID="timer-paused">
                {tv && controlsVisible ? 'Paused' : clockStatusHint(tv, 'paused')}
              </Text>
            ) : null}
            {timer.snapshot.running && !(tv && controlsVisible) ? (
              <Text style={[styles.hint, tv && scaleTvStyle(hintTv, typeScale), { color: palette.muted }]} testID="timer-hint">
                {clockStatusHint(tv, 'running')}
              </Text>
            ) : null}
          </View>
        </Pressable>
      </View>
      <Overlay
        pointerEvents="box-none"
        style={[styles.overlay, { paddingTop: safe.top }]}
        {...(useFocusGuideOverlay ? { autoFocus: true, destinations: overlayDestinations } : {})}
      >
        {tv && appleFrame ? (
          <View
            collapsable={false}
            pointerEvents={confirmKind === null ? 'box-none' : 'none'}
            style={[
              styles.controlsTv,
              {
                flexDirection: 'column',
                justifyContent: 'flex-end',
                alignItems: 'center',
                gap: 0,
                bottom: safe.bottom + 8,
                left: appleFrame.inset,
                right: appleFrame.inset,
              },
            ]}
          >
            <View
              style={{
                alignSelf: 'stretch',
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                gap: appleFrame.button.gap,
              }}
            >
              {transportButtons}
            </View>
          </View>
        ) : tv ? (
          <View
            collapsable={false}
            pointerEvents={confirmKind === null ? 'box-none' : 'none'}
            style={[
              styles.controlsTv,
              {
                bottom: safe.bottom + 8,
                right: Math.max(18, safe.right),
                left: Math.max(18, safe.left),
              },
            ]}
          >
            {transportButtons}
          </View>
        ) : null}
        <View style={[styles.top, tv ? { height: brandHeight } : null]} pointerEvents="box-none">
          {tv ? (
            <View pointerEvents="none" style={styles.tvBrand}>
              {headerLogo && branding.logoUri ? (
                <BrandLogo
                  uri={branding.logoUri}
                  contentFit="contain"
                  testID="timer-logo"
                  style={{ width: clockChrome.logo, height: clockChrome.logo }}
                />
              ) : null}
              <Text
                style={[
                  styles.tvGym,
                  {
                    color: palette.text,
                    fontSize: clockChrome.name,
                    lineHeight: clockChrome.name + 6,
                    fontFamily: clockFontFamily(branding.clockWeight),
                  },
                ]}
                numberOfLines={1}
                testID="timer-gym"
              >
                {branding.gymName}
              </Text>
            </View>
          ) : (
            <Text
              style={[styles.gym, { color: palette.text, paddingHorizontal: headerSlot }]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.45}
              pointerEvents="none"
            >
              {branding.gymName}
            </Text>
          )}
          {showBack ? (
            <TvFocusPressable
              accent={palette.text}
              accessibilityRole="button"
              testID="timer-back"
              onPress={() => {
                dismissActiveWorkout();
                router.back();
              }}
              hitSlop={12}
              style={() => [styles.backButton, { left: Math.max(18, safe.left) }]}
            >
              <Text style={[styles.back, { color: palette.text }]}>Back</Text>
            </TvFocusPressable>
          ) : null}
          {tv ? null : (
            <View style={[styles.cornerSlot, { right: Math.max(18, safe.right) }]}>
              <CornerLogo branding={branding} />
            </View>
          )}
        </View>
        {confirmKind === 'reset' ? (
          <View style={[styles.confirm, tv && fitTvStyle(styles.confirm, width, height), tv ? styles.confirmTv : null]} testID="reset-confirm">
            <Text style={[styles.confirmTitle, tv && fitTvStyle(styles.confirmTitle, width, height)]}>{RESET_CONFIRM.title}</Text>
            <BigButton
              label={RESET_CONFIRM.no}
              color={digits}
              variant="ghost"
              onPress={declineReset}
              testID="confirm-reset-no"
              hasTVPreferredFocus={tv ? preferDialog && RESET_CONFIRM.initialFocus === 'no' : undefined}
              onFocus={tv ? () => setPreferDialog(false) : undefined}
              onHost={tv ? onConfirmCancelHost : undefined}
              focusDown={tv ? confirmResetTag : null}
              focusUp={tv ? confirmCancelTag : null}
              focusable={tv ? true : undefined}
            />
            <BigButton
              label={RESET_CONFIRM.yes}
              color={digits}
              onPress={acceptReset}
              testID="confirm-reset-yes"
              onHost={tv ? onConfirmResetHost : undefined}
              focusUp={tv ? confirmCancelTag : null}
              focusDown={tv ? confirmResetTag : null}
              focusable={tv ? true : undefined}
            />
          </View>
        ) : null}
        {summary && summaryVisible ? (
          <View
            pointerEvents={tv ? 'none' : 'box-none'}
            focusable={false}
            style={[
              styles.summarySlot,
              tv
                ? {
                    top: headerBlock,
                    bottom: (appleFrame ? appleFrame.faceBottom : safe.bottom) + Math.round(120 * typeScale),
                    left: safe.left,
                    right: safe.right,
                  }
                : { top: 64, bottom: safe.bottom + 140, left: Math.max(16, safe.left), right: Math.max(16, safe.right) },
            ]}
          >
            <RoundSummaryCard
              summary={summary}
              timeText={finishTimeText}
              showSplits={showsSplits(partMode)}
              accent={phaseText}
              scale={tv ? typeScale * 1.4 : 1}
              onReps={tv ? undefined : rounds.setReps}
              onUndo={tv ? undefined : undoLastRound}
              onHide={tv ? undefined : () => setHiddenSummary(summaryKey)}
            />
          </View>
        ) : null}
        {!tv && controlsVisible ? (
        <View
          pointerEvents="box-none"
          onLayout={(event) => {
            const next = Math.round(event.nativeEvent.layout.height);
            setControlsHeight((current) => (current === next ? current : next));
          }}
          style={[
            landscape ? styles.controlsLandscape : styles.controls,
            {
              bottom: safe.bottom + 8,
              right: landscape ? Math.max(18, safe.right) : centeredInset(width, TRANSPORT_MAX_WIDTH, Math.max(18, safe.right)),
              left: !landscape ? centeredInset(width, TRANSPORT_MAX_WIDTH, Math.max(18, safe.left)) : undefined,
            },
          ]}
        >
          {roundsShown && !finished ? (
            <RoundTapBar
              count={rounds.counter.marks.length}
              color={phaseColor}
              enabled={countOpen && confirmKind === null}
              canUndo={rounds.counter.marks.length > 0 && confirmKind === null}
              onCount={tapRound}
              onUndo={undoLastRound}
              compact={landscape}
            />
          ) : null}
          {transport.map((button) => {
            if (button.role === 'primary' && timer.snapshot.phase !== 'idle' && timer.snapshot.phase !== 'finished') {
              return null;
            }
            return (
              <BigButton
                key={button.role}
                label={button.label}
                color={digits}
                variant={button.variant}
                onPress={() => pressTransport(button.role)}
                testID={button.testID}
              />
            );
          })}
        </View>
        ) : null}
      </Overlay>
    </View>
  );
}

function phaseInk(phase: Phase, branding: Branding, warningActive: boolean): string {
  if (warningActive && (phase === 'work' || phase === 'leadIn')) return branding.warningColor;
  switch (phase) {
    case 'work':
      return branding.workColor;
    case 'rest':
      return branding.restColor;
    case 'leadIn':
      return branding.leadInColor;
    case 'idle':
    case 'finished':
      return branding.digitColor;
    default: {
      const unused: never = phase;
      return unused;
    }
  }
}

function acceptPress(kind: 'select' | 'menu', pressClaim: { current: PressClaim | null }): boolean {
  const next = claimPress(kind, Date.now(), pressClaim.current);
  pressClaim.current = next.claim;
  return next.accept;
}

const roundTv = { fontSize: 52, lineHeight: 64 };
const labelTv = { fontSize: 32, lineHeight: 40 };
const hintTv = { fontSize: 26, lineHeight: 34 };
const countTv = { fontSize: 52, lineHeight: 64 };
const splitsTv = { fontSize: 30, lineHeight: 40 };
const partTv = { fontSize: 36, lineHeight: 46 };
const nextTv = { fontSize: 28, lineHeight: 36 };
const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#07080A',
  },
  edge: {
    height: 8,
  },
  wash: {
    ...StyleSheet.absoluteFill,
    opacity: 0.14,
  },
  vignette: {
    ...StyleSheet.absoluteFill,
    borderWidth: 72,
    borderColor: 'rgba(0,0,0,0.55)',
  },
  face: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  clockBlock: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
  },
  digitSlot: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
    zIndex: 0,
  },
  overlay: {
    ...StyleSheet.absoluteFill,
  },
  top: {
    height: 64,
    justifyContent: 'center',
  },
  backButton: {
    position: 'absolute',
    left: 18,
    top: 0,
    bottom: 0,
    justifyContent: 'center',
    zIndex: 1,
  },
  back: {
    fontFamily: 'OswaldMedium',
    fontSize: 18,
  },
  cornerSlot: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    justifyContent: 'center',
  },
  gym: {
    position: 'absolute',
    left: 0,
    right: 0,
    textAlign: 'center',
    paddingHorizontal: 108,
    fontFamily: 'OswaldMedium',
    fontSize: 18,
    letterSpacing: 0.4,
  },
  tvBrand: {
    alignItems: 'center',
    justifyContent: 'flex-start',
    gap: 8,
  },
  tvGym: {
    alignSelf: 'stretch',
    textAlign: 'center',
    fontFamily: 'Oswald',
  },
  phaseFlow: {
    alignSelf: 'center',
    textAlign: 'center',
    fontFamily: 'OswaldMedium',
    letterSpacing: 2,
    textTransform: 'uppercase',
  },
  metaFlow: {
    alignSelf: 'stretch',
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  phaseTv: {
    fontSize: 48,
    lineHeight: 60,
    letterSpacing: 6,
  },
  roundTv: {
    fontSize: 52,
    lineHeight: 64,
  },
  labelTv: {
    fontSize: 32,
    lineHeight: 40,
  },
  hintTv: {
    fontSize: 26,
    lineHeight: 34,
  },
  phase: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: '100%',
    textAlign: 'center',
    fontFamily: 'OswaldMedium',
    fontSize: 22,
    lineHeight: 30,
    letterSpacing: 4,
    textTransform: 'uppercase',
  },
  clock: {
    textAlign: 'center',
    fontFamily: 'Oswald',
    fontVariant: ['tabular-nums'],
    includeFontPadding: false,
    backgroundColor: 'transparent',
    textShadowColor: 'rgba(0,0,0,0.28)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  meta: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: '100%',
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  round: {
    textAlign: 'center',
    alignSelf: 'stretch',
    fontFamily: 'Oswald',
    fontSize: 28,
    lineHeight: 36,
    letterSpacing: 0.6,
  },
  label: {
    textAlign: 'center',
    alignSelf: 'stretch',
    fontFamily: 'OswaldMedium',
    fontSize: 16,
    lineHeight: 22,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
  },
  warning: {
    marginTop: 8,
    textAlign: 'center',
    alignSelf: 'stretch',
    fontFamily: 'Oswald',
    fontSize: 28,
    lineHeight: 36,
    letterSpacing: 1,
  },
  paused: {
    marginTop: 8,
    textAlign: 'center',
    alignSelf: 'stretch',
    fontFamily: 'Oswald',
    fontSize: 26,
    lineHeight: 34,
    letterSpacing: 1,
  },
  count: {
    marginTop: 6,
    textAlign: 'center',
    alignSelf: 'stretch',
    fontFamily: 'Oswald',
    fontSize: 26,
    lineHeight: 34,
    letterSpacing: 0.5,
    fontVariant: ['tabular-nums'],
  },
  splits: {
    marginTop: 2,
    textAlign: 'center',
    alignSelf: 'stretch',
    fontFamily: 'OswaldMedium',
    fontSize: 15,
    lineHeight: 21,
    fontVariant: ['tabular-nums'],
  },
  part: {
    marginTop: 4,
    textAlign: 'center',
    alignSelf: 'stretch',
    fontFamily: 'OswaldMedium',
    fontSize: 17,
    lineHeight: 23,
    letterSpacing: 0.4,
  },
  next: {
    textAlign: 'center',
    alignSelf: 'stretch',
    fontFamily: 'OswaldMedium',
    fontSize: 14,
    lineHeight: 20,
    letterSpacing: 0.6,
  },
  summarySlot: {
    position: 'absolute',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 1,
  },
  hint: {
    marginTop: 4,
    textAlign: 'center',
    alignSelf: 'stretch',
    fontSize: 14,
    lineHeight: 20,
  },
  confirm: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: '32%',
    alignSelf: 'center',
    width: 420,
    // Slide Over and a one-third Split View on iPad are narrower than 420.
    maxWidth: '92%',
    marginHorizontal: 'auto',
    gap: 12,
    padding: 24,
    borderRadius: 20,
    backgroundColor: 'rgba(7,8,10,0.92)',
    borderWidth: 2,
    borderColor: 'rgba(244,247,251,0.3)',
  },
  confirmTv: {
    zIndex: 2,
  },
  confirmTitle: {
    color: chrome.text,
    fontFamily: 'Oswald',
    fontSize: 36,
    textAlign: 'center',
    marginBottom: 8,
  },
  controls: {
    position: 'absolute',
    left: 18,
    right: 18,
    bottom: 8,
    gap: 10,
    zIndex: 3,
  },
  controlsTv: {
    position: 'absolute',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 24,
  },
  controlsLandscape: {
    position: 'absolute',
    right: 18,
    bottom: 12,
    width: 248,
    gap: 10,
    zIndex: 3,
  },
});
