import Constants from 'expo-constants';
import { File, Paths } from 'expo-file-system';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';

import { relayConfigFromExtra } from '@/src/remote/relay/config';
import { connectRealtime } from '@/src/remote/relay/realtime';

import { finishAssembly, startAssembly, takeChunk, type LogoAssembly } from '../cloud/assemble';
import {
  logoCloudChannel,
  logoUploadOriginFromExtra,
  logoUploadPageUrl,
  readLogoCloudMessage,
} from '../cloud/protocol';
import { prepareLogo } from '../logo';
import type { Branding } from '../types';
import { applyUploadedLogo } from './applyUpload';
import { LOGO_LISTEN_MS } from './limits';
import type { ReceiverPhase } from './receiverPhase';
import { createPairingToken } from './token';

/**
 * Vega OS has no TCP server, so the phone cannot open a page served by the TV.
 * The QR opens the hosted logo page, which sends the photo over the same
 * Supabase Realtime relay the phone remote uses.
 */
export const VEGA_LOGO_UPLOAD_UNAVAILABLE =
  'This TV cannot open a Wi-Fi logo page. Set SUPABASE_URL, SUPABASE_ANON_KEY, and LOGO_UPLOAD_ORIGIN in the Vega build, or paste an https image link below.';

export function useLogoReceiver(
  branding: Branding,
  update: (patch: Partial<Branding>) => Promise<void>,
): { phase: ReceiverPhase; restart: () => void } {
  const [phase, setPhase] = useState<ReceiverPhase>({ kind: 'starting' });
  const [generation, setGeneration] = useState(0);
  const brandingRef = useRef(branding);
  const updateRef = useRef(update);

  useEffect(() => {
    brandingRef.current = branding;
    updateRef.current = update;
  }, [branding, update]);

  useFocusEffect(
    useCallback(() => {
      if (!Number.isFinite(generation)) return undefined;
      const extra = Constants.expoConfig?.extra;
      const relay = relayConfigFromExtra(extra);
      const origin = logoUploadOriginFromExtra(extra);
      if (!relay || !origin) {
        setPhase({ kind: 'unavailable', message: VEGA_LOGO_UPLOAD_UNAVAILABLE });
        return undefined;
      }
      const relayConfig = relay;
      const uploadOrigin = origin;

      let stopped = false;
      let token = createPairingToken();
      let assembly: LogoAssembly | null = null;
      let pendingName = '';
      let link = connect(token);
      let timer: ReturnType<typeof setTimeout> | undefined;

      const publishReady = (saved: boolean) => {
        const url = logoUploadPageUrl({
          origin: uploadOrigin,
          token,
          supabaseUrl: relayConfig.url,
          anonKey: relayConfig.anonKey,
        });
        if (!url) {
          setPhase({ kind: 'unavailable', message: VEGA_LOGO_UPLOAD_UNAVAILABLE });
          return;
        }
        setPhase({ kind: 'ready', url, saved });
      };

      function connect(next: string) {
        return connectRealtime({
          config: relayConfig,
          channel: logoCloudChannel(next),
          listener: {
            joined: () => {
              if (!stopped) publishReady(false);
            },
            message: (payload) => {
              void onMessage(payload);
            },
            closed: () => {
              if (stopped) return;
              // Stay on the same QR. A dropped relay socket should rejoin instead of
              // leaving the phone sending into a channel the TV already left.
              setTimeout(() => {
                if (!stopped) link = connect(token);
              }, 600);
            },
          },
        });
      }

      async function onMessage(payload: unknown) {
        if (stopped) return;
        const message = readLogoCloudMessage(payload);
        if (!message) return;
        if (message.kind === 'logo-hello') {
          if (message.token !== token) return;
          link.send({ kind: 'logo-ready', gymName: brandingRef.current.gymName });
          return;
        }
        if (message.kind === 'logo-meta') {
          if (message.token !== token) return;
          assembly = startAssembly(message);
          pendingName = message.gymName;
          return;
        }
        if (message.kind === 'logo-chunk') {
          if (!assembly || message.token !== token) return;
          takeChunk(assembly, message.token, message.index, message.data);
          return;
        }
        if (message.kind !== 'logo-done' || message.token !== token || !assembly) return;
        const finished = finishAssembly(assembly);
        assembly = null;
        if ('error' in finished) {
          link.send({ kind: 'logo-ack', ok: false, message: finished.error });
          return;
        }
        try {
          await applyUploadedLogo(
            {
              image: finished.bytes,
              extension: finished.kind === 'png' ? 'png' : 'jpg',
              patch: pendingName ? { gymName: pendingName } : {},
            },
            {
              writeTempFile,
              prepareLogo,
              update: (patch) => updateRef.current(patch),
              deleteTempFile,
            },
          );
          link.send({ kind: 'logo-ack', ok: true, message: 'The TV has the logo. You can close this page.' });
          const previous = link;
          token = createPairingToken();
          previous.close();
          if (!stopped) {
            link = connect(token);
            publishReady(true);
          }
        } catch {
          link.send({
            kind: 'logo-ack',
            ok: false,
            message: 'This TV could not save that image. Try a smaller JPEG or PNG.',
          });
        }
      }

      setPhase({ kind: 'starting' });
      timer = setTimeout(() => {
        stopped = true;
        link.close();
        setPhase({ kind: 'expired' });
      }, LOGO_LISTEN_MS);

      return () => {
        stopped = true;
        if (timer) clearTimeout(timer);
        link.close();
      };
    }, [generation]),
  );

  const restart = useCallback(() => {
    setGeneration((value) => value + 1);
  }, []);

  return { phase, restart };
}

async function writeTempFile(name: string, bytes: Uint8Array): Promise<string> {
  const file = new File(Paths.cache, name);
  file.create({ overwrite: true });
  try {
    await file.write(bytes);
  } catch (error) {
    if (file.exists) file.delete();
    throw error;
  }
  return file.uri;
}

async function deleteTempFile(uri: string): Promise<void> {
  const file = new File(uri);
  if (file.exists) file.delete();
}
