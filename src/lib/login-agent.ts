/** Pure helpers for the sign-in record (roadmap #40). */
import { createHash } from 'node:crypto';

/** "Chrome · Android", "Safari · iPhone": enough for a person to recognise their own device, nothing more. */
export function describeAgent(ua: string): string {
  const browser = /Edg\//.test(ua) ? 'Edge' : /OPR\/|Opera/.test(ua) ? 'Opera' : /SamsungBrowser/.test(ua) ? 'Samsung Internet'
    : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : '';
  const system = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows'
    : /Mac OS X|Macintosh/.test(ua) ? 'Mac' : /CrOS/.test(ua) ? 'ChromeOS' : /Linux/.test(ua) ? 'Linux' : '';
  return [browser, system].filter(Boolean).join(' · ') || '?';
}

/** IPv4 `a.b.c.x`; IPv6 the first three groups; nothing else is kept. */
export function ipPrefix(ip: string): string {
  const v4 = ip.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.\d{1,3}$/);
  if (v4) return `${v4[1]}.${v4[2]}.${v4[3]}.x`;
  if (ip.includes(':')) return `${ip.split(':').slice(0, 3).join(':')}:…`;
  return '';
}

/** The device cookie is a random id; only its hash is stored. */
export const deviceHash = (id: string) => createHash('sha256').update(`device:${id}`).digest('hex').slice(0, 32);
export const DEVICE_COOKIE = 'dc_device';
export const isDeviceId = (id: unknown): id is string => typeof id === 'string' && /^[0-9a-f-]{36}$/i.test(id);
