import { parseLanEndpoint } from './lan/framing';
import { isPairingToken, normalizePairingCode } from './relay/pairing';

/**
 * The TV's QR code is a link into the phone app's Remote tab, using the
 * app's own scheme. The phone's camera opens it, so the app needs no camera
 * permission. The link carries the 6-digit code, the one-time token that lets
 * the TV wrap the secret, and the TV's local address when it has one.
 */
export const REMOTE_LINK_SCHEME = 'americana';

export interface RemotePairTarget {
  code: string;
  token: string | null;
  lan: { host: string; port: number } | null;
}

export function remotePairUrl(input: { code: string; token: string | null; lan: string | null }): string | null {
  const code = normalizePairingCode(input.code);
  if (!code) return null;
  const params = [`code=${code}`];
  if (input.token && isPairingToken(input.token)) params.push(`t=${input.token}`);
  if (input.lan && parseLanEndpoint(input.lan)) params.push(`lan=${input.lan}`);
  return `${REMOTE_LINK_SCHEME}://remote?${params.join('&')}`;
}

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/** Route params from the link, or null when there is no usable code. */
export function parseRemotePairParams(params: {
  code?: string | string[];
  t?: string | string[];
  lan?: string | string[];
}): RemotePairTarget | null {
  const code = normalizePairingCode(first(params.code) ?? '');
  if (!code) return null;
  const token = first(params.t);
  return {
    code,
    token: isPairingToken(token) ? token : null,
    lan: parseLanEndpoint(first(params.lan)),
  };
}
