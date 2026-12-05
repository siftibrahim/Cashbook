import net from 'net';

const PRIVATE_HOSTNAME_PATTERNS = [
  /^localhost$/i,
  /^127\./,
  /^0\.0\.0\.0$/,
  /^::1$/i,
  /^\[::1\]$/i,
  /\.local$/i,
  /\.internal$/i,
  /\.localhost$/i,
  /^metadata\.google\.internal$/i,
];

function isPrivateIpv4(ip: string): boolean {
  const parts = ip.split('.').map((p) => Number(p));
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return false;
  }
  const [a, b] = parts;
  if (a === 10) return true;
  if (a === 127) return true;
  if (a === 0) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  return false;
}

function isPrivateIpv6(ip: string): boolean {
  const clean = ip.replace(/^\[|\]$/g, '').toLowerCase();
  if (clean === '::1' || clean === '::') return true;
  if (clean.startsWith('fc') || clean.startsWith('fd')) return true; // ULA
  if (clean.startsWith('fe80:')) return true; // Link-local
  if (clean.startsWith('::ffff:')) {
    const v4 = clean.slice(7);
    if (net.isIPv4(v4)) return isPrivateIpv4(v4);
  }
  return false;
}

/**
 * Validates outbound HTTP/HTTPS URLs to protect server-side fetch calls against SSRF.
 */
export function validateSafeExternalUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(String(rawUrl || '').trim());
  } catch {
    throw new Error('অবৈধ URL ফরম্যাট প্রদান করা হয়েছে');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('শুধুমাত্র HTTP অথবা HTTPS URL অনুমোদিত');
  }

  if (parsed.username || parsed.password) {
    throw new Error('URL-এ সরাসরি ইউজারনেম বা পাসওয়ার্ড অনুমোদিত নয়');
  }

  const host = parsed.hostname.toLowerCase();
  if (!host || PRIVATE_HOSTNAME_PATTERNS.some((re) => re.test(host))) {
    throw new Error('অভ্যন্তরীণ বা লোকালহোস্ট ঠিকানায় সংযোগ অনুমোদিত নয়');
  }

  const cleanHost = host.replace(/^\[|\]$/g, '');
  const ipVersion = net.isIP(cleanHost);
  if (ipVersion === 4 && isPrivateIpv4(cleanHost)) {
    throw new Error('প্রাইভেট আইপি ঠিকানায় সংযোগ অনুমোদিত নয়');
  }
  if (ipVersion === 6 && isPrivateIpv6(cleanHost)) {
    throw new Error('প্রাইভেট IPv6 ঠিকানায় সংযোগ অনুমোদিত নয়');
  }

  return parsed;
}

/**
 * Sanitizes user/admin-provided public action URLs (for announcements/updates).
 * Permits only https:, http:, or relative paths starting with '/'.
 */
export function sanitizePublicHref(rawUrl: unknown): string {
  const val = String(rawUrl || '').trim();
  if (!val) return '';
  if (val.startsWith('/') && !val.startsWith('//')) {
    return val;
  }
  try {
    const parsed = new URL(val);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    // ignore invalid URLs
  }
  return '';
}
