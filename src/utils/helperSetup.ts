import type { HelperSystem } from '../config/helper';
import type { HelperHealthResponse } from '../types/helper';

export type HelperSetupState =
  /** Nothing answers: not installed, or not running. */
  | 'offline'
  /** An old helper (manual install) that does not set itself up. */
  | 'outdated'
  /** The helper runs and is still getting its video tools. */
  | 'tools'
  /** The helper runs but a tool could not be installed. */
  | 'tools-missing'
  | 'ready';

export const helperSetupState = (
  health: HelperHealthResponse | null
): HelperSetupState => {
  if (!health) return 'offline';
  if (!health.helperVersion || (health.apiVersion ?? 1) < 2) return 'outdated';
  const tools = [health.dependencies.ytDlp, health.dependencies.ffmpeg];
  if (tools.every((tool) => tool.available)) return 'ready';
  if (tools.some((tool) => tool.state === 'missing')) return 'tools-missing';
  return 'tools';
};

/** Best guess of the creator's system, from the Hub window's user agent. */
export const detectHelperSystem = (userAgent: string): HelperSystem => {
  if (/Windows/i.test(userAgent)) return 'windows';
  if (/Mac OS X|Macintosh/i.test(userAgent)) return 'mac';
  if (/Ubuntu|Debian|Mint/i.test(userAgent)) return 'debian';
  if (/Linux|X11/i.test(userAgent)) return 'debian';
  return 'other';
};
