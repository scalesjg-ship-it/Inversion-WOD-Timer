/** A LAN connect that does not open in this long falls back to the relay. */
export const LAN_CONNECT_MS = 3000;
/** How long the phone waits for the TV's offer before calling the code wrong. */
export const OFFER_WAIT_MS = 12_000;
/** Raw socket keepalive. A signed clock ping runs on its own, shorter timer. */
export const LAN_PING_MS = 20_000;
/** Signed ping used to measure the TV's clock offset. */
export const CLOCK_PING_MS = 5_000;
/** Connected but no clock this long after asking: the TV may have unpaired this phone while it was away. */
export const SILENT_TV_MS = 10_000;
/**
 * After a command, ignore TV reports that disagree until this passes or the
 * TV echoes the command. Long enough for a relay round trip, short enough
 * that a watch tap still lands.
 */
export const CATCHUP_HOLD_MS = 3_000;
/** Let a preset open the timer screen before telling that TV where the clock is. */
export const ADOPT_AFTER_PRESET_MS = 600;

export const PHONE_UNPAIRED_MESSAGE = 'The TV unpaired this phone. Pair again from Settings → Remote on the TV.';
export const PHONE_NO_ROUTE_MESSAGE = 'This TV is not on this Wi-Fi, and internet pairing is not set up in this build.';
/** A typed code only works over the internet relay. */
export const PHONE_SCAN_INSTEAD_MESSAGE = 'A typed code needs internet pairing, which is not set up in this build. Scan the QR code on the TV instead.';
export const PHONE_SILENT_MESSAGE = 'The TV is not answering. If it was unpaired, unpair here and pair again.';
export const PHONE_TV_LIMIT_MESSAGE = 'This phone can run 6 TVs. Unpair one to add another.';
