/**
 * The Apple Watch speaks the shared remote-control protocol in src/remote/protocol.ts.
 * These names keep the watch code and WatchWire.swift readable. The wire format is one.
 */

import {
  REMOTE_EVENTS,
  REMOTE_MAX_BYTES,
  REMOTE_PHASES,
  REMOTE_PRIMARIES,
  REMOTE_PROTOCOL_VERSION,
  REMOTE_SERVICE_NAME,
  WATCH_COMMAND_NAMES,
  type RemoteAck,
  type RemoteCommand,
  type RemoteEvent,
  type RemoteEventName,
  type RemoteMessage,
  type RemotePhase,
  type RemotePrimary,
  type RemoteState,
} from '../remote/protocol';

export { decodeMessage, encodeMessage, readMessage, takeFrames } from '../remote/protocol';

export const WATCH_PROTOCOL_VERSION = REMOTE_PROTOCOL_VERSION;
export const WATCH_SERVICE_NAME = REMOTE_SERVICE_NAME;
export const WATCH_MAX_BYTES = REMOTE_MAX_BYTES;
export const WATCH_PHASES = REMOTE_PHASES;
export const WATCH_COMMANDS = WATCH_COMMAND_NAMES;
export const WATCH_EVENTS = REMOTE_EVENTS;
export const WATCH_PRIMARIES = REMOTE_PRIMARIES;

export type WatchPhase = RemotePhase;
export type WatchCommandName = (typeof WATCH_COMMAND_NAMES)[number];
export type WatchEventName = RemoteEventName;
export type WatchPrimary = RemotePrimary;
export type WatchState = RemoteState;
export type WatchEvent = RemoteEvent;
export type WatchCommand = RemoteCommand;
export type WatchAck = RemoteAck;
export type WatchMessage = RemoteMessage;
