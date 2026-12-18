/**
 * Where a video comes from. Shared by the helper and the q-app so both agree
 * on what a link is, on duplicate checks and on QDN identifiers.
 */
export type SourcePlatform =
  | 'youtube'
  | 'rumble'
  | 'odysee'
  | 'bitchute'
  | 'peertube'
  | 'vimeo'
  | 'dailymotion'
  | 'substack'
  | 'web';

export const PLATFORM_LABELS: Record<SourcePlatform, string> = {
  youtube: 'YouTube',
  rumble: 'Rumble',
  odysee: 'Odysee',
  bitchute: 'BitChute',
  peertube: 'PeerTube',
  vimeo: 'Vimeo',
  dailymotion: 'Dailymotion',
  substack: 'Substack',
  web: 'Web',
};

/** Short codes used inside QDN identifiers. YouTube has none, as before. */
const IDENTIFIER_CODES: Record<SourcePlatform, string> = {
  youtube: '',
  rumble: 'rb',
  odysee: 'od',
  bitchute: 'bc',
  peertube: 'pt',
  vimeo: 'vm',
  dailymotion: 'dm',
  substack: 'ss',
  web: 'wb',
};

export interface DetectedSource {
  platform: SourcePlatform;
  /** Stable id of the video on its platform; used for duplicate checks. */
  sourceId: string;
  url: string;
}

export type SourceCheck =
  | { ok: true; source: DetectedSource }
  | { ok: false; reason: string };

const hostIs = (hostname: string, domain: string) =>
  hostname === domain || hostname.endsWith(`.${domain}`);

const isPrivateIpv4 = (hostname: string) => {
  const parts = hostname.split('.').map(Number);
  if (parts.length !== 4 || parts.some((p) => !Number.isInteger(p))) {
    return false;
  }
  const [a, b] = parts;
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168)
  );
};

/**
 * Links to this computer or the home network are refused: any q-app open in
 * Hub can call the helper, and it must not be used to read local services.
 */
const isLocalHost = (hostname: string) => {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  return (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    !host.includes('.') ||
    host.includes(':') || // IPv6 literal
    isPrivateIpv4(host)
  );
};

const segments = (url: URL) => url.pathname.split('/').filter(Boolean);

const youtubeId = (url: URL) => {
  if (hostIs(url.hostname, 'youtu.be')) return segments(url)[0] ?? '';
  const v = url.searchParams.get('v');
  if (v) return v;
  const [first, second] = segments(url);
  return ['shorts', 'live', 'embed', 'v'].includes(first ?? '')
    ? (second ?? '')
    : '';
};

const detectKnown = (url: URL): DetectedSource | null => {
  const host = url.hostname.toLowerCase();
  const parts = segments(url);

  if (
    hostIs(host, 'youtube.com') ||
    hostIs(host, 'youtu.be') ||
    hostIs(host, 'youtube-nocookie.com')
  ) {
    const id = youtubeId(url);
    return id ? { platform: 'youtube', sourceId: id, url: url.href } : null;
  }

  if (hostIs(host, 'rumble.com')) {
    // /v6abcd-some-title.html or /embed/v6abcd/
    const page = /^(v[0-9a-z]+)-/i.exec(parts[0] ?? '')?.[1];
    const embed = parts[0] === 'embed' ? parts[1] : undefined;
    const id = page || embed;
    return id ? { platform: 'rumble', sourceId: id, url: url.href } : null;
  }

  if (hostIs(host, 'odysee.com')) {
    // /name:claimid or /@channel:x/name:claimid
    const last = decodeURIComponent(parts[parts.length - 1] ?? '');
    if (!last || last.startsWith('@')) return null;
    const [name, claim] = last.split(/[:#]/);
    return {
      platform: 'odysee',
      sourceId: claim || name,
      url: url.href,
    };
  }

  if (hostIs(host, 'bitchute.com')) {
    const index = parts.findIndex((p) => p === 'video' || p === 'embed');
    const id = index >= 0 ? parts[index + 1] : undefined;
    return id ? { platform: 'bitchute', sourceId: id, url: url.href } : null;
  }

  if (hostIs(host, 'vimeo.com')) {
    const id = parts.find((p) => /^\d+$/.test(p));
    return id ? { platform: 'vimeo', sourceId: id, url: url.href } : null;
  }

  if (hostIs(host, 'dailymotion.com') || hostIs(host, 'dai.ly')) {
    const id = hostIs(host, 'dai.ly')
      ? parts[0]
      : parts[0] === 'video'
        ? parts[1]
        : undefined;
    return id
      ? { platform: 'dailymotion', sourceId: id.split('_')[0], url: url.href }
      : null;
  }

  if (hostIs(host, 'substack.com') && parts[0] === 'p' && parts[1]) {
    return {
      platform: 'substack',
      sourceId: `${host.split('.')[0]}-${parts[1]}`,
      url: url.href,
    };
  }

  // PeerTube runs on many servers; its watch links have a fixed shape.
  if (parts[0] === 'w' && parts[1] && parts[1] !== 'p') {
    return {
      platform: 'peertube',
      sourceId: `${host}-${parts[1]}`,
      url: url.href,
    };
  }
  if (
    parts[0] === 'videos' &&
    (parts[1] === 'watch' || parts[1] === 'embed') &&
    parts[2]
  ) {
    return {
      platform: 'peertube',
      sourceId: `${host}-${parts[2]}`,
      url: url.href,
    };
  }

  return null;
};

export const checkSourceUrl = (value: string): SourceCheck => {
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    return { ok: false, reason: 'This is not a web link.' };
  }

  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    return { ok: false, reason: 'Only http and https links are supported.' };
  }
  if (url.username || url.password) {
    return { ok: false, reason: 'Links with a user name are not supported.' };
  }
  if (isLocalHost(url.hostname)) {
    return {
      ok: false,
      reason: 'Links to this computer or the home network are not allowed.',
    };
  }

  const known = detectKnown(url);
  if (known) return { ok: true, source: known };

  const host = url.hostname.toLowerCase();
  if (hostIs(host, 'youtube.com') || hostIs(host, 'rumble.com')) {
    return { ok: false, reason: 'This link does not point to one video.' };
  }

  // Any other site: yt-dlp knows many. The id is the address itself.
  return {
    ok: true,
    source: {
      platform: 'web',
      sourceId: `${host}${url.pathname}`.replace(/\/+$/, ''),
      url: url.href,
    },
  };
};

export const detectSource = (value: string): DetectedSource | null => {
  const check = checkSourceUrl(value);
  return check.ok ? check.source : null;
};

/** Same value for every link to the same video. */
export const sourceFingerprint = (value: string) => {
  const source = detectSource(value);
  return source
    ? `${source.platform}:${source.sourceId.toLowerCase()}`
    : value.trim();
};

const sanitizeIdentifierPart = (value: string, max: number) =>
  value
    .toLowerCase()
    .replace(/https?:\/\//g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, max)
    .replace(/-+$/g, '');

/**
 * The QDN identifier part for a source: `<youtube id>` as before, or
 * `<platform code>-<id>` for other sites. At most 36 characters.
 */
export const sourceIdentifierPart = (source: DetectedSource) => {
  const code = IDENTIFIER_CODES[source.platform];
  const id = sanitizeIdentifierPart(source.sourceId, code ? 32 : 36);
  return code ? `${code}-${id}` : id;
};
