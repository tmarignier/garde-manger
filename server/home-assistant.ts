import type { IncomingHttpHeaders } from 'node:http';
import type { User } from '../shared/types.ts';

// Home Assistant's Supervisor is the only way into the app. It logs the family
// in, then forwards their requests from this address (its "ingress"), which is
// the same on every installation.
export const SUPERVISOR_ADDRESS = '172.30.32.2';

// An IPv4 address is reported as '::ffff:172.30.32.2' when the server listens
// on both IPv4 and IPv6.
export function isSameAddress(remoteAddress: string | undefined, address: string): boolean {
  return remoteAddress === address || remoteAddress === `::ffff:${address}`;
}

// Node.js reads header bytes as latin1, while Home Assistant sends UTF-8:
// 'Léa' would arrive as 'LÃ©a'. A value that is not UTF-8 is kept as it is.
function decodeHeader(value: string): string {
  const decoded = Buffer.from(value, 'latin1').toString('utf8');
  return decoded.includes('\uFFFD') ? value : decoded;
}

function readHeader(value: string | string[] | undefined): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const text = decodeHeader(value).normalize('NFC').trim();
  return text === '' ? null : text;
}

// Who is using Home Assistant, from the headers added by the Supervisor. They
// can only be trusted on a request that comes from it. Null when it does not
// know the user; the display name is missing when the user has none.
export function readHomeAssistantUser(headers: IncomingHttpHeaders): User | null {
  const name = readHeader(headers['x-remote-user-display-name']) ?? readHeader(headers['x-remote-user-name']);
  return name === null ? null : { name };
}
