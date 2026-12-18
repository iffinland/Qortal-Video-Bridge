const trimTrailingSlash = (value: string) => value.replace(/\/+$/, '');

const defaultHelperUrl = 'http://127.0.0.1:3001';

export const getHelperUrl = () => {
  const configuredUrl = import.meta.env.VITE_VIDEO_HELPER_URL?.trim();

  if (!configuredUrl) {
    return defaultHelperUrl;
  }

  return trimTrailingSlash(configuredUrl);
};

export const HELPER_RELEASES_URL =
  'https://github.com/iffinland/Qortal-Video-Bridge/releases/latest';

export type HelperSystem = 'windows' | 'debian' | 'linux' | 'mac' | 'other';

/** Installer files of the latest release; their names never change. */
export const HELPER_DOWNLOADS: Record<
  'windows' | 'debian' | 'linux',
  { label: string; file: string }
> = {
  windows: { label: 'Windows', file: 'QortalVideoBridge-Setup.exe' },
  debian: {
    label: 'Ubuntu, Debian, Linux Mint',
    file: 'qortal-video-bridge_amd64.deb',
  },
  linux: { label: 'Other Linux', file: 'qortal-video-bridge-linux-x64.tar.gz' },
};

export const helperDownloadUrl = (file: string) =>
  `${HELPER_RELEASES_URL}/download/${file}`;
