import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import { useTVEventHandler } from './tvEvents';

import { acceptRemotePress } from './keyAction';
import { mapRemoteEvent, type RemoteCommand, type RemoteContext } from './remoteMap';

export function useRemoteCommands(
  context: RemoteContext,
  onCommand: (command: RemoteCommand) => void,
): void {
  const contextRef = useRef(context);
  const onCommandRef = useRef(onCommand);
  const pendingDown = useRef(new Set<string>());

  useEffect(() => {
    contextRef.current = context;
  }, [context]);

  useEffect(() => {
    onCommandRef.current = onCommand;
  }, [onCommand]);

  useTVEventHandler((event) => {
    // On Vega OS 2.0 (kepler), hardware Back fires both BackHandler and useTVEventHandler.
    // BackHandler is the authoritative back handler on Vega, so ignore duplicate 'back' TV events.
    if ((Platform.OS as string) === 'kepler' && event.eventType === 'back') return;
    const decision = acceptRemotePress(
      event.eventType,
      event.eventKeyAction as number | string | undefined,
      pendingDown.current,
    );
    pendingDown.current = decision.pendingDown;
    if (!decision.accept) return;
    const command = mapRemoteEvent(event.eventType, contextRef.current);
    if (command.type === 'ignore') return;
    onCommandRef.current(command);
  });
}
