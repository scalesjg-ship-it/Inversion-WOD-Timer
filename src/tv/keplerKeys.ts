/** Vega names the play/pause key `playpause`. The timer map also accepts `playPause`. */
export function normalizeKeplerEventType(eventType: string): string {
  return eventType === 'playpause' ? 'playPause' : eventType;
}
