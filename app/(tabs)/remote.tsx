import * as Haptics from 'expo-haptics';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useBranding } from '@/src/branding/BrandingProvider';
import { readableDigitColor } from '@/src/branding/color';
import { readLogoBytes } from '@/src/branding/persistLogo';
import { RouteErrorBoundary } from '@/src/components/RouteErrorBoundary';
import { RoundTapBar } from '@/src/components/RoundCounter';
import { BigButton } from '@/src/components/ui';
import { parseRemotePairParams } from '@/src/remote/pairLink';
import { usePhoneRemoteContext } from '@/src/remote/phone/PhoneRemoteProvider';
import { MAX_PHONE_TVS } from '@/src/remote/phone/storage';
import { connectionLabel, needsConfirm, remoteControls, remoteRoundControls, tvStatusLabel } from '@/src/remote/phone/view';
import type { RemoteCommandName, RemotePresetItem } from '@/src/remote/protocol';
import { pressAllowOnTv, showsManualPairField } from '@/src/remote/relay/exchange';
import { normalizePairingCode } from '@/src/remote/relay/pairing';
import { chrome } from '@/src/theme/chrome';
import { readableColumn } from '@/src/theme/layout';

export function ErrorBoundary(props: { error: Error; retry: () => Promise<void> }) {
  return <RouteErrorBoundary {...props} />;
}

function logoFromDataUri(uri: string | null): { bytes: Uint8Array; mime: 'jpeg' | 'png' } | null {
  if (!uri) return null;
  const match = /^data:image\/(png|jpeg|jpg);base64,([A-Za-z0-9+/=]+)$/.exec(uri);
  if (!match) return null;
  try {
    const binary = globalThis.atob(match[2] ?? '');
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    return { bytes, mime: match[1] === 'png' ? 'png' : 'jpeg' };
  } catch {
    return null;
  }
}

/**
 * Phone remote for a TV running Anthem Gym Timer. A coach on the floor can
 * start, pause, nudge the clock, move between rounds, and pick a preset.
 * The TV's QR code opens this tab with the pairing details in the link.
 */
export default function RemoteScreen() {
  const tv = Platform.isTV === true;
  if (tv) {
    return (
      <SafeAreaView style={styles.safe}>
        <Text style={styles.body}>Pair a phone from Settings → Remote on this TV.</Text>
      </SafeAreaView>
    );
  }
  return <PhoneRemoteScreen />;
}

function PhoneRemoteScreen() {
  const { branding } = useBranding();
  const accent = readableDigitColor(branding.uiColor, chrome.bg);
  const remote = usePhoneRemoteContext();
  const params = useLocalSearchParams<{ code?: string; t?: string; lan?: string }>();
  const handledLink = useRef<string | null>(null);
  const [typed, setTyped] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [hiddenAck, setHiddenAck] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const { snapshot } = remote;
  const cancelPairing = remote.cancelPairing;
  useFocusEffect(
    useCallback(() => {
      return () => {
        cancelPairing();
      };
    }, [cancelPairing]),
  );
  const connected = snapshot.status === 'connected';
  const controls = remoteControls(snapshot.state, connected);
  const roundControls = remoteRoundControls(snapshot.state, connected);
  const hasTvs = snapshot.tvs.length > 0;
  const seenTvs = useRef(snapshot.tvs.length);
  useEffect(() => {
    if (snapshot.tvs.length > seenTvs.current) {
      setAdding(false);
      setTyped('');
      setNotice(null);
    }
    seenTvs.current = snapshot.tvs.length;
  }, [snapshot.tvs.length]);

  // A scanned QR code opens americana://remote?code=…&t=…&lan=… once.
  useEffect(() => {
    if (!remote.ready) return;
    const target = parseRemotePairParams(params);
    if (!target) return;
    const key = `${target.code}.${target.token ?? ''}.${target.lan?.host ?? ''}`;
    if (handledLink.current === key) return;
    handledLink.current = key;
    remote.pair(target);
    router.setParams({ code: undefined, t: undefined, lan: undefined });
  }, [params, remote]);

  // A refused command says so briefly. Commands the TV took need no message.
  const ack = snapshot.lastAck;
  const refused = ack && !ack.ok && ack.id !== hiddenAck ? 'The TV did not take that one.' : null;
  useEffect(() => {
    if (!ack || ack.ok) return undefined;
    const id = setTimeout(() => setHiddenAck(ack.id), 2500);
    return () => clearTimeout(id);
  }, [ack]);

  const send = (command: RemoteCommandName, presetId?: string) => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined);
    if (!remote.send(command, presetId)) setNotice('Not connected to the TV yet.');
  };

  const confirmThen = (command: RemoteCommandName, title: string, message: string, action: string, presetId?: string) => {
    if (!needsConfirm(command, snapshot.state)) {
      send(command, presetId);
      return;
    }
    Alert.alert(title, message, [
      { text: 'Cancel', style: 'cancel' },
      { text: action, style: command === 'reset' ? 'destructive' : 'default', onPress: () => send(command, presetId) },
    ]);
  };

  const confirmUnpair = (pairingId: string, name: string) => {
    Alert.alert(`Unpair ${name}?`, 'This phone stops controlling that TV. The TV forgets this phone.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Unpair', style: 'destructive', onPress: () => remote.unpair(pairingId) },
    ]);
  };

  const pairTyped = () => {
    const code = normalizePairingCode(typed);
    if (!code) {
      setNotice('Enter the 6 digits shown on the TV.');
      return;
    }
    setNotice(null);
    remote.pair({ code, token: null, lan: null });
  };

  if (!hasTvs) {
    const pairing = snapshot.status === 'pairing';
    return (
      <SafeAreaView style={styles.safe} edges={['top']}>
        <ScrollView contentContainerStyle={[styles.content, readableColumn]} keyboardShouldPersistTaps="handled" testID="screen-remote">
          <Text style={[styles.title, { color: accent }]}>Remote</Text>
          <Text style={styles.body}>
            Run the gym clocks from this phone. On a TV, open Settings, then Remote, then Pair a phone. Scan the QR code with
            this phone&apos;s camera, or type the code here. You can add more TVs after the first one connects.
          </Text>
          {showsManualPairField(pairing) ? (
            <>
              <TextInput
                testID="remote-code"
                value={typed}
                onChangeText={(value) => setTyped(value.replace(/[^\d ]/g, '').slice(0, 7))}
                placeholder="123 456"
                placeholderTextColor={chrome.muted}
                keyboardType="number-pad"
                inputMode="numeric"
                textContentType="oneTimeCode"
                autoComplete="one-time-code"
                maxLength={7}
                onSubmitEditing={pairTyped}
                accessibilityLabel="Pairing code from the TV"
                style={styles.codeInput}
              />
              <BigButton label="Pair" color={accent} onPress={pairTyped} testID="remote-pair" />
            </>
          ) : (
            <>
              <Text style={styles.body} testID="remote-pairing">
                {pressAllowOnTv(snapshot.message)}
              </Text>
              <BigButton label="Cancel" color={accent} variant="ghost" onPress={remote.cancelPairing} testID="remote-cancel" />
            </>
          )}
          {showsManualPairField(pairing) && (snapshot.message || notice) ? (
            <Text style={styles.alert} testID="remote-message">
              {snapshot.message ?? notice}
            </Text>
          ) : null}
          {showsManualPairField(pairing) ? (
            <Text style={styles.small}>
              Same Wi-Fi as the TV is fastest and needs no internet. A typed code pairs over the internet.
            </Text>
          ) : null}
        </ScrollView>
      </SafeAreaView>
    );
  }

  const state = snapshot.state;
  const phaseInk = state?.color ?? accent;
  const phaseText = readableDigitColor(phaseInk, chrome.bg);
  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={[styles.content, readableColumn]} testID="screen-remote">
        <Text style={[styles.title, { color: accent }]}>Remote</Text>
        {snapshot.tvs.map((tv) => (
          <View key={tv.pairingId} style={styles.tvRow} testID={`remote-tv-${tv.pairingId}`}>
            <View style={styles.tvCopy}>
              <Text style={styles.presetName} numberOfLines={1}>
                {tv.name}
              </Text>
              <Text
                style={[styles.small, tv.status === 'connected' ? null : styles.alert]}
                testID={snapshot.tvs.length === 1 ? 'remote-connection' : `remote-tv-status-${tv.pairingId}`}
              >
                {tvStatusLabel(tv.status)}
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Unpair ${tv.name}`}
              onPress={() => confirmUnpair(tv.pairingId, tv.name)}
              hitSlop={12}
              testID={snapshot.tvs.length === 1 ? 'remote-unpair' : `remote-unpair-${tv.pairingId}`}
            >
              <Text style={[styles.link, { color: accent }]}>Unpair</Text>
            </Pressable>
          </View>
        ))}
        {snapshot.tvs.length < MAX_PHONE_TVS && !adding && !snapshot.pairing ? (
          <BigButton label="Add another TV" color={accent} variant="ghost" onPress={() => setAdding(true)} testID="remote-add-tv" />
        ) : null}
        {adding || snapshot.pairing ? (
          <>
            {showsManualPairField(snapshot.pairing) ? (
              <>
                <TextInput
                  testID="remote-code"
                  value={typed}
                  onChangeText={(value) => setTyped(value.replace(/[^\d ]/g, '').slice(0, 7))}
                  placeholder="123 456"
                  placeholderTextColor={chrome.muted}
                  keyboardType="number-pad"
                  inputMode="numeric"
                  textContentType="oneTimeCode"
                  autoComplete="one-time-code"
                  maxLength={7}
                  onSubmitEditing={pairTyped}
                  accessibilityLabel="Pairing code from the TV"
                  style={styles.codeInput}
                />
                <BigButton label="Pair" color={accent} onPress={pairTyped} testID="remote-pair" />
              </>
            ) : (
              <Text style={styles.body} testID="remote-pairing">
                {pressAllowOnTv(snapshot.message)}
              </Text>
            )}
            <BigButton
              label="Cancel"
              color={accent}
              variant="ghost"
              onPress={() => {
                remote.cancelPairing();
                setAdding(false);
                setNotice(null);
              }}
              testID="remote-cancel"
            />
          </>
        ) : null}
        {snapshot.tvs.length === 1 ? null : (
          <Text style={[styles.small, connected ? null : styles.alert]}>{connected ? 'Controls go to every connected TV.' : connectionLabel(snapshot)}</Text>
        )}
        {snapshot.message && !snapshot.pairing ? (
          <Text style={styles.alert} testID="remote-status-message">
            {snapshot.message}
          </Text>
        ) : null}

        <View
          style={[styles.mirror, { borderColor: phaseInk }]}
          accessible
          accessibilityLabel={state ? `${state.phaseText}, ${state.timeText}, ${state.roundText}` : 'Waiting for the TV clock'}
          testID="remote-mirror"
        >
          <View pointerEvents="none" style={[styles.wash, { backgroundColor: phaseInk }]} />
          <Text style={[styles.phase, { color: phaseText }]} numberOfLines={1}>
            {state ? state.phaseText : '—'}
          </Text>
          <Text style={styles.clock} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.5} testID="remote-clock">
            {state ? state.timeText : '--:--'}
          </Text>
          <Text style={styles.round} numberOfLines={1}>
            {state ? state.roundText : 'Waiting for the TV'}
          </Text>
          {state?.label ? (
            <Text style={styles.small} numberOfLines={1}>
              {state.label}
            </Text>
          ) : null}
        </View>

        {state && !controls.active ? (
          <Text style={styles.body} testID="remote-idle">
            No timer is open on the TV. Pick a preset to start one.
          </Text>
        ) : null}

        {controls.primary ? (
          <BigButton
            label={controls.primary.label}
            color={phaseInk}
            onPress={() => send(controls.primary?.command ?? 'start')}
            testID="remote-primary"
          />
        ) : null}

        {roundControls.visible ? (
          <View style={styles.roundBlock} testID="remote-rounds">
            {roundControls.text ? (
              <Text style={[styles.round, { color: phaseText }]} testID="remote-count-text">
                {roundControls.text}
              </Text>
            ) : null}
            {roundControls.finished ? (
              <View style={styles.row}>
                <PadButton
                  label="− rep"
                  onPress={() => remote.setReps(Math.max(0, roundControls.reps - 1))}
                  disabled={!connected || roundControls.reps === 0}
                  testID="remote-reps-minus"
                />
                <PadButton
                  label="+ rep"
                  onPress={() => remote.setReps(roundControls.reps + 1)}
                  disabled={!connected}
                  testID="remote-reps-plus"
                />
                <PadButton
                  label="+5"
                  onPress={() => remote.setReps(roundControls.reps + 5)}
                  disabled={!connected}
                  testID="remote-reps-plus5"
                />
              </View>
            ) : (
              <RoundTapBar
                count={roundControls.counted}
                color={phaseInk}
                enabled={roundControls.canCount}
                canUndo={roundControls.canUndo}
                onCount={() => send('countRound')}
                onUndo={() => send('undoRound')}
              />
            )}
          </View>
        ) : null}

        <View style={styles.row}>
          <PadButton label="−10 s" onPress={() => send('seekBack')} disabled={!controls.canSeek} testID="remote-back10" />
          <PadButton label="+10 s" onPress={() => send('seekForward')} disabled={!controls.canSeek} testID="remote-fwd10" />
        </View>
        <View style={styles.row}>
          <PadButton label="Prev round" onPress={() => send('previousRound')} disabled={!controls.canStep} testID="remote-prev" />
          <PadButton label="Next round" onPress={() => send('nextRound')} disabled={!controls.canStep} testID="remote-next" />
        </View>
        <PadButton
          label="Reset"
          onPress={() => confirmThen('reset', 'Reset the TV clock?', 'The clock goes back to the start.', 'Reset')}
          disabled={!controls.canReset}
          testID="remote-reset"
        />
        <BigButton
          label="Send gym name and logo to TV"
          color={accent}
          variant="ghost"
          onPress={() => {
            void readLogoBytes(branding.logoUri).then((logo) => {
              const sent = remote.sendBrand({
                gymName: branding.gymName,
                logo: logo?.bytes ?? logoFromDataUri(branding.logoUri)?.bytes ?? null,
                mime: logo?.mime ?? logoFromDataUri(branding.logoUri)?.mime,
              });
              setNotice(sent ? 'Sent this phone’s gym name and logo to the TV.' : 'Connect to the TV first.');
            });
          }}
          testID="remote-send-brand"
        />

        {refused ?? notice ? (
          <Text style={styles.alert} testID="remote-notice">
            {refused ?? notice}
          </Text>
        ) : null}

        <Text style={styles.section}>Presets on the TV</Text>
        {snapshot.presets.length === 0 ? (
          <Text style={styles.small}>{connected ? 'Loading presets…' : 'Presets show once the TV connects.'}</Text>
        ) : (
          snapshot.presets.map((preset) => (
            <PresetRow
              key={preset.id}
              preset={preset}
              disabled={!connected}
              onPress={() =>
                confirmThen(
                  'preset',
                  `Start ${preset.name}?`,
                  'This replaces the timer that is on the TV.',
                  'Start',
                  preset.id,
                )
              }
            />
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function PadButton({ label, onPress, disabled, testID }: { label: string; onPress: () => void; disabled: boolean; testID: string }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => [styles.pad, disabled && styles.padDisabled, pressed && !disabled && styles.padPressed]}
    >
      <Text style={[styles.padText, disabled && styles.padTextDisabled]}>{label}</Text>
    </Pressable>
  );
}

function PresetRow({ preset, onPress, disabled }: { preset: RemotePresetItem; onPress: () => void; disabled: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Start ${preset.name} on the TV`}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      testID={`remote-preset-${preset.id}`}
      style={({ pressed }) => [styles.preset, pressed && styles.padPressed, disabled && styles.padDisabled]}
    >
      <Text style={styles.presetName}>{preset.name}</Text>
      {preset.detail ? <Text style={styles.small}>{preset.detail}</Text> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: chrome.bg },
  content: { padding: 20, paddingBottom: 40, gap: 12 },
  tvRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: chrome.line,
    backgroundColor: chrome.surface,
    paddingVertical: 12,
    paddingHorizontal: 16,
  },
  tvCopy: { flex: 1, gap: 2 },
  title: { fontFamily: 'Oswald', fontSize: 36, lineHeight: 42 },
  link: { fontFamily: 'OswaldMedium', fontSize: 18 },
  body: { color: chrome.text, fontSize: 16, lineHeight: 22 },
  small: { color: chrome.muted, fontSize: 14, lineHeight: 20 },
  alert: { color: chrome.gold, fontSize: 15, lineHeight: 21 },
  section: {
    marginTop: 12,
    color: chrome.muted,
    fontFamily: 'OswaldMedium',
    fontSize: 13,
    letterSpacing: 1.4,
    textTransform: 'uppercase',
  },
  codeInput: {
    minHeight: 64,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: chrome.line,
    backgroundColor: chrome.surface,
    color: chrome.text,
    fontFamily: 'Oswald',
    fontSize: 32,
    letterSpacing: 6,
    textAlign: 'center',
  },
  mirror: {
    borderRadius: 20,
    borderWidth: 3,
    paddingVertical: 18,
    paddingHorizontal: 16,
    alignItems: 'center',
    overflow: 'hidden',
    backgroundColor: chrome.surface,
  },
  wash: { ...StyleSheet.absoluteFill, opacity: 0.16 },
  phase: { fontFamily: 'OswaldMedium', fontSize: 20, letterSpacing: 4, textTransform: 'uppercase' },
  clock: {
    alignSelf: 'stretch',
    textAlign: 'center',
    color: chrome.text,
    fontFamily: 'Oswald',
    fontSize: 88,
    lineHeight: 112,
    fontVariant: ['tabular-nums'],
  },
  round: { color: chrome.text, fontFamily: 'Oswald', fontSize: 22, lineHeight: 28 },
  row: { flexDirection: 'row', gap: 12 },
  roundBlock: { gap: 8 },
  pad: {
    flex: 1,
    minHeight: 64,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: chrome.line,
    backgroundColor: chrome.surfaceRaised,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  padPressed: { opacity: 0.7 },
  padDisabled: { opacity: 0.4 },
  padText: { color: chrome.text, fontFamily: 'OswaldMedium', fontSize: 22 },
  padTextDisabled: { color: chrome.muted },
  preset: {
    borderRadius: 14,
    borderWidth: 2,
    borderColor: chrome.line,
    backgroundColor: chrome.surface,
    paddingVertical: 12,
    paddingHorizontal: 16,
    gap: 2,
  },
  presetName: { color: chrome.text, fontFamily: 'OswaldMedium', fontSize: 20 },
});

