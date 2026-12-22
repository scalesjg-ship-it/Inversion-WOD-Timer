import type { Branding } from '../types';
import type { ReceiverPhase } from './receiverPhase';

/**
 * Vega OS v1 has no TCP server module, so this TV cannot host the Wi-Fi logo
 * upload. The Brand screen still shows the https image link field underneath.
 */
export const VEGA_LOGO_UPLOAD_UNAVAILABLE =
  'This TV cannot open a Wi-Fi link for a logo. Paste an https image link below to save one on this TV.';

export function useLogoReceiver(
  _branding: Branding,
  _update: (patch: Partial<Branding>) => Promise<void>,
): { phase: ReceiverPhase; restart: () => void } {
  return {
    phase: { kind: 'unavailable', message: VEGA_LOGO_UPLOAD_UNAVAILABLE },
    restart: () => undefined,
  };
}
