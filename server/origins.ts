import { promises as fs } from 'node:fs';
import path from 'node:path';

/**
 * Which web pages may call the helper. Qortal Hub loads q-apps from the
 * node it uses, so the page origin is the node address: a node on this
 * computer (any port, also through an SSH tunnel), Hub's public node, or a
 * node the creator allowed on the helper's setup page.
 */

export const PUBLIC_NODE_ORIGINS = ['https://ext-node.qortal.link'];

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

/** Lower-case `scheme://host[:port]`, or null for anything else. */
export const normalizeOrigin = (value: string) => {
  try {
    const url = new URL(value.trim());
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    if (url.username || url.password) return null;
    return url.origin.toLowerCase();
  } catch {
    return null;
  }
};

export const isLoopbackOrigin = (origin: string) => {
  const normalized = normalizeOrigin(origin);
  if (!normalized) return false;
  const host = new URL(normalized).hostname;
  return LOOPBACK_HOSTS.has(host) || /^127\.\d+\.\d+\.\d+$/.test(host);
};

/** Host header values the helper answers to (no DNS rebinding). */
export const isAllowedHostHeader = (host: string | undefined, port: number) => {
  if (!host) return false;
  const value = host.toLowerCase();
  return ['localhost', '127.0.0.1', '[::1]'].some(
    (name) => value === `${name}:${port}`
  );
};

export class OriginPolicy {
  private approved = new Set<string>();
  private readonly fromSettings: Set<string>;
  private readonly refused = new Map<string, number>();

  constructor(
    private readonly dataDir: string,
    settingsOrigins: string[] = []
  ) {
    this.fromSettings = new Set(
      settingsOrigins
        .map(normalizeOrigin)
        .filter((value): value is string => Boolean(value))
    );
  }

  private get file() {
    return path.join(this.dataDir, 'allowed-origins.json');
  }

  async load() {
    try {
      const stored = JSON.parse(await fs.readFile(this.file, 'utf8')) as {
        origins?: string[];
      };
      this.approved = new Set(
        (stored.origins ?? [])
          .map(normalizeOrigin)
          .filter((value): value is string => Boolean(value))
      );
    } catch {
      this.approved = new Set();
    }
  }

  private async save() {
    await fs.mkdir(this.dataDir, { recursive: true });
    await fs.writeFile(
      this.file,
      JSON.stringify({ origins: [...this.approved] }, null, 2)
    );
  }

  allows(origin: string) {
    const normalized = normalizeOrigin(origin);
    if (!normalized) return false;
    return (
      isLoopbackOrigin(normalized) ||
      PUBLIC_NODE_ORIGINS.includes(normalized) ||
      this.fromSettings.has(normalized) ||
      this.approved.has(normalized)
    );
  }

  /** Remembers a refused origin so the setup page can offer to allow it. */
  noteRefused(origin: string) {
    const normalized = normalizeOrigin(origin);
    if (!normalized) return;
    this.refused.set(normalized, Date.now());
    if (this.refused.size > 10) {
      const oldest = [...this.refused.entries()].sort((a, b) => a[1] - b[1])[0];
      this.refused.delete(oldest[0]);
    }
  }

  async approve(origin: string) {
    const normalized = normalizeOrigin(origin);
    if (!normalized) return false;
    this.approved.add(normalized);
    this.refused.delete(normalized);
    await this.save();
    return true;
  }

  async revoke(origin: string) {
    const normalized = normalizeOrigin(origin);
    if (!normalized || !this.approved.delete(normalized)) return false;
    await this.save();
    return true;
  }

  get summary() {
    return {
      builtIn: ['This computer (any port)', ...PUBLIC_NODE_ORIGINS],
      fromSettings: [...this.fromSettings],
      approved: [...this.approved],
      refused: [...this.refused.keys()],
    };
  }
}
