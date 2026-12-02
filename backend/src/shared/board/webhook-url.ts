import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { ValidationError } from '../http/validators.js';

export class WebhookResolutionError extends Error {
  constructor(message = 'Não foi possível resolver o host da URL') {
    super(message);
    this.name = 'WebhookResolutionError';
  }
}

function isPrivateIpv4(address: string): boolean {
  const parts = address.split('.').map(Number);
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return true;
  const [a, b, c] = parts as [number, number, number, number];
  return a === 0
    || a === 10
    || a === 127
    || (a === 100 && b >= 64 && b <= 127)
    || (a === 169 && b === 254)
    || (a === 172 && b >= 16 && b <= 31)
    || (a === 192 && b === 168)
    || (a === 192 && b === 0)
    || (a === 198 && (b === 18 || b === 19))
    || (a === 198 && b === 51 && c === 100)
    || (a === 203 && b === 0 && c === 113)
    || a >= 224;
}

function isPrivateIpv6(address: string): boolean {
  const lower = address.toLowerCase();
  if (lower === '::' || lower === '::1') return true;
  if (lower.startsWith('fc') || lower.startsWith('fd')) return true;
  if (/^(fe8|fe9|fea|feb)/.test(lower)) return true;
  if (lower.startsWith('::ffff:') || lower.startsWith('2001:db8') || lower.startsWith('ff')) return true;
  return false;
}

function isPublicAddress(address: string): boolean {
  const version = isIP(address);
  if (version === 4) return !isPrivateIpv4(address);
  if (version === 6) return !isPrivateIpv6(address);
  return false;
}

export interface ResolvedWebhookUrl {
  readonly url: URL;
  readonly addresses: readonly { readonly address: string; readonly family: number }[];
}

export async function resolvePublicWebhookUrl(value: string): Promise<ResolvedWebhookUrl> {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new ValidationError([{ field: 'url', message: 'URL inválida' }]);
  }
  if (url.protocol !== 'https:') {
    throw new ValidationError([{ field: 'url', message: 'Use uma URL HTTPS pública' }]);
  }
  const hostname = url.hostname.replace(/^\[|\]$/g, '');
  if (hostname.length === 0) {
    throw new ValidationError([{ field: 'url', message: 'Use uma URL HTTPS pública' }]);
  }
  let addresses: { readonly address: string; readonly family: number }[];
  if (isIP(hostname) !== 0) {
    addresses = [{ address: hostname, family: isIP(hostname) }];
  } else {
    try {
      addresses = await lookup(hostname, { all: true, verbatim: true });
    } catch {
      throw new WebhookResolutionError();
    }
  }
  if (addresses.length === 0 || addresses.some((entry) => !isPublicAddress(entry.address))) {
    throw new ValidationError([{ field: 'url', message: 'Use uma URL HTTPS pública' }]);
  }
  const ordered = [
    ...addresses.filter((entry) => entry.family === 4),
    ...addresses.filter((entry) => entry.family !== 4),
  ];
  if (ordered.length === 0) {
    throw new ValidationError([{ field: 'url', message: 'Use uma URL HTTPS pública' }]);
  }
  return { url, addresses: ordered };
}

export async function assertPublicWebhookUrl(value: string): Promise<void> {
  await resolvePublicWebhookUrl(value);
}
