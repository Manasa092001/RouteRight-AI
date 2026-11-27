/**
 * Purpose: SSRF-hardened URL validation and authorized online road image fetching.
 * Use cases: Allows users to supply an authorized public road image URL while strictly
 * blocking private networks, loopback addresses, cloud metadata endpoints, and non-image
 * responses.
 */

import dns from 'node:dns/promises';
import net from 'node:net';
import { APP_CONFIG } from '../config/appConfig';
import { logInfo, logWarn } from './logger';

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'metadata.google.internal',
  'metadata',
]);

/**
 * Checks whether an IPv4 or IPv6 address belongs to loopback, private, link-local,
 * carrier-grade NAT, or multicast ranges.
 */
export function isPrivateOrReservedIp(ipAddress: string): boolean {
  const normalized = ipAddress.trim().toLowerCase();

  if (net.isIPv4(normalized)) {
    const parts = normalized.split('.').map((p) => Number.parseInt(p, 10));
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) {
      return true;
    }
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true; // link-local / cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a >= 224) return true; // multicast / reserved
    return false;
  }

  if (net.isIPv6(normalized)) {
    if (normalized === '::1' || normalized === '::') return true;
    if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true; // ULA
    if (normalized.startsWith('fe8') || normalized.startsWith('fe9') || normalized.startsWith('fea') || normalized.startsWith('feb')) {
      return true; // link-local
    }
    if (normalized.startsWith('::ffff:')) {
      return isPrivateOrReservedIp(normalized.slice(7));
    }
    return false;
  }

  return true;
}

/**
 * Synchronously validates URL syntax, protocol (`http:` / `https:`), and hostname
 * against loopback, metadata, and private IP blocks.
 */
export function validatePublicImageUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('Please enter a valid web URL starting with https:// or http://.');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Only http:// and https:// image URLs are allowed.');
  }

  if (parsed.username || parsed.password) {
    throw new Error('URLs containing embedded credentials are not allowed.');
  }

  const host = parsed.hostname.toLowerCase();
  if (!host || BLOCKED_HOSTNAMES.has(host) || host.endsWith('.local') || host.endsWith('.internal')) {
    throw new Error('Internal or local hostnames are blocked for security.');
  }

  const strippedHost = host.startsWith('[') && host.endsWith(']') ? host.slice(1, -1) : host;
  if (net.isIP(strippedHost) && isPrivateOrReservedIp(strippedHost)) {
    throw new Error('Private or reserved IP addresses cannot be fetched.');
  }

  return parsed;
}

/**
 * Fetches an authorized online road image after DNS resolution checks, MIME verification,
 * and strict byte-size enforcement.
 */
export async function fetchAuthorizedOnlineImage(rawUrl: string): Promise<{
  dataUrl: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  label: string;
}> {
  const parsed = validatePublicImageUrl(rawUrl);
  logInfo('fetchAuthorizedOnlineImage', 'Validating remote image URL', {
    host: parsed.hostname,
    protocol: parsed.protocol,
  });

  // Resolve DNS records to ensure the domain does not point to a private/metadata IP.
  const hostWithoutBrackets =
    parsed.hostname.startsWith('[') && parsed.hostname.endsWith(']')
      ? parsed.hostname.slice(1, -1)
      : parsed.hostname;

  if (!net.isIP(hostWithoutBrackets)) {
    const records = await dns.lookup(hostWithoutBrackets, { all: true });
    if (records.length === 0 || records.some((rec) => isPrivateOrReservedIp(rec.address))) {
      logWarn('fetchAuthorizedOnlineImage', 'Blocked URL resolving to private/reserved address', {
        host: parsed.hostname,
      });
      throw new Error('The target image host resolves to a restricted network address.');
    }
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12_000);

  try {
    const response = await fetch(parsed.toString(), {
      method: 'GET',
      redirect: 'error',
      signal: controller.signal,
      headers: {
        Accept: 'image/jpeg,image/png,image/webp;q=0.9',
        'User-Agent': 'RouteRight-AI-ImageFetcher/1.0',
      },
    });

    if (!response.ok) {
      throw new Error(`Image server returned HTTP ${response.status}.`);
    }

    const rawContentType = (response.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
    if (!APP_CONFIG.upload.allowedMimeTypes.includes(rawContentType)) {
      throw new Error('The URL did not return a supported JPEG, PNG, or WebP road image.');
    }

    const contentLengthHeader = response.headers.get('content-length');
    if (contentLengthHeader && Number.parseInt(contentLengthHeader, 10) > APP_CONFIG.upload.maxSingleImageBytes) {
      throw new Error('Remote image exceeds the 8 MB size limit.');
    }

    const arrayBuffer = await response.arrayBuffer();
    if (arrayBuffer.byteLength === 0 || arrayBuffer.byteLength > APP_CONFIG.upload.maxSingleImageBytes) {
      throw new Error('Remote image is empty or exceeds the 8 MB size limit.');
    }

    const base64 = Buffer.from(arrayBuffer).toString('base64');
    const mimeType = rawContentType as 'image/jpeg' | 'image/png' | 'image/webp';
    const pathSegment = parsed.pathname.split('/').filter(Boolean).pop() ?? 'online-road-image';
    const label = pathSegment.slice(0, 80);

    logInfo('fetchAuthorizedOnlineImage', 'Remote road image fetched cleanly', {
      host: parsed.hostname,
      mimeType,
      bytes: arrayBuffer.byteLength,
    });

    return {
      dataUrl: `data:${mimeType};base64,${base64}`,
      mimeType,
      label,
    };
  } finally {
    clearTimeout(timeout);
  }
}
