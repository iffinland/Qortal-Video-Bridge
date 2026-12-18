import { createHash } from 'node:crypto';
import { createWriteStream, existsSync, promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { runProcess } from './process.js';

/**
 * Finds or installs the programs the helper needs. yt-dlp comes from its
 * official standalone builds, which include what sites such as Rumble need;
 * it is checked against the release's SHA2-256SUMS and kept up to date.
 * ffmpeg comes from the computer when it has one, otherwise from the
 * BtbN builds (Linux and Windows), checked against their checksums.
 */

export type ToolName = 'ytDlp' | 'ffmpeg';
export type ToolState = 'checking' | 'downloading' | 'ready' | 'missing';
export type ToolSource = 'settings' | 'helper' | 'computer';

export interface ToolStatus {
  state: ToolState;
  /** 0..1 while downloading. */
  progress?: number;
  version?: string;
  source?: ToolSource;
  binary?: string;
  /** For ffmpeg: the matching ffprobe. */
  probeBinary?: string;
  message?: string;
}

const isWindows = process.platform === 'win32';
const exe = (name: string) => (isWindows ? `${name}.exe` : name);

export const helperDataDir = () => {
  if (process.env.QVB_DATA_DIR?.trim()) return process.env.QVB_DATA_DIR.trim();
  if (isWindows) {
    return path.join(
      process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'),
      'QortalVideoBridge'
    );
  }
  if (process.platform === 'darwin') {
    return path.join(
      os.homedir(),
      'Library',
      'Application Support',
      'QortalVideoBridge'
    );
  }
  return path.join(
    process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share'),
    'qortal-video-bridge'
  );
};

/** The yt-dlp standalone build for this computer, if there is one. */
export const ytDlpAssetName = (
  platform: NodeJS.Platform = process.platform,
  arch: string = process.arch
) => {
  if (platform === 'win32' && arch === 'x64') return 'yt-dlp.exe';
  if (platform === 'linux' && arch === 'x64') return 'yt-dlp_linux';
  if (platform === 'linux' && arch === 'arm64') return 'yt-dlp_linux_aarch64';
  if (platform === 'darwin') return 'yt-dlp_macos';
  return null;
};

/** BtbN's name part for this computer, if it builds ffmpeg for it. */
export const ffmpegTarget = (
  platform: NodeJS.Platform = process.platform,
  arch: string = process.arch
) => {
  if (platform === 'win32' && arch === 'x64') return 'win64';
  if (platform === 'linux' && arch === 'x64') return 'linux64';
  if (platform === 'linux' && arch === 'arm64') return 'linuxarm64';
  return null;
};

/** Reads `<sha256>  <file>` lines. */
export const parseChecksums = (text: string) => {
  const sums = new Map<string, string>();
  for (const line of text.split(/\r?\n/)) {
    const match = /^([0-9a-f]{64})\s+\*?(.+)$/i.exec(line.trim());
    if (match) sums.set(match[2].trim(), match[1].toLowerCase());
  }
  return sums;
};

/** The newest stable GPL build in a BtbN checksum list, e.g. n9.1. */
export const pickFfmpegAsset = (names: string[], target: string) => {
  const pattern = new RegExp(
    `^ffmpeg-n(\\d+)\\.(\\d+)-latest-${target}-gpl-\\d+\\.\\d+\\.(zip|tar\\.xz)$`
  );
  let best: { name: string; major: number; minor: number } | null = null;
  for (const name of names) {
    const match = pattern.exec(name);
    if (!match) continue;
    const major = Number(match[1]);
    const minor = Number(match[2]);
    if (
      !best ||
      major > best.major ||
      (major === best.major && minor > best.minor)
    ) {
      best = { name, major, minor };
    }
  }
  return best?.name ?? null;
};

const YT_DLP_RELEASES = 'https://github.com/yt-dlp/yt-dlp/releases';
const FFMPEG_RELEASE =
  'https://github.com/BtbN/FFmpeg-Builds/releases/download/latest';
const UPDATE_CHECK_MS = 24 * 60 * 60 * 1000;
const USER_AGENT = 'Qortal-Video-Bridge-helper';

const fetchText = async (url: string) => {
  const response = await fetch(url, {
    headers: { 'User-Agent': USER_AGENT },
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
  return response.text();
};

/** Downloads to `target`, checking the SHA-256 before the file is kept. */
const downloadVerified = async (
  url: string,
  target: string,
  expectedSha256: string,
  onProgress: (fraction: number) => void
) => {
  const response = await fetch(url, {
    headers: { 'User-Agent': USER_AGENT },
    signal: AbortSignal.timeout(30 * 60_000),
  });
  if (!response.ok || !response.body) {
    throw new Error(`Download failed: HTTP ${response.status}`);
  }
  const total = Number(response.headers.get('content-length')) || 0;
  const hash = createHash('sha256');
  let received = 0;
  const partial = `${target}.part`;
  await pipeline(
    Readable.fromWeb(response.body as import('node:stream/web').ReadableStream),
    new Transform({
      transform(chunk: Buffer, _encoding, callback) {
        hash.update(chunk);
        received += chunk.length;
        if (total) onProgress(Math.min(received / total, 1));
        callback(null, chunk);
      },
    }),
    createWriteStream(partial)
  );
  const actual = hash.digest('hex');
  if (actual !== expectedSha256.toLowerCase()) {
    await fs.rm(partial, { force: true });
    throw new Error(
      'The downloaded file did not match its published checksum, so it was not used.'
    );
  }
  await fs.rename(partial, target);
};

const firstLine = (text: string) => text.split(/\r?\n/)[0]?.trim() || '';

const toolVersion = async (binary: string, args: string[]) => {
  const { stdout } = await runProcess(binary, args, { cwd: os.tmpdir() });
  return firstLine(stdout);
};

const fileSha256 = async (file: string) => {
  const hash = createHash('sha256');
  await pipeline((await fs.open(file)).createReadStream(), hash);
  return hash.digest('hex');
};

interface StoredState {
  ytDlpCheckedAt?: number;
}

export interface ToolManagerOptions {
  dataDir?: string;
  ytDlpBin?: string;
  ffmpegBin?: string;
  ffprobeBin?: string;
  log?: (message: string) => void;
}

export class ToolManager {
  private readonly dataDir: string;
  private readonly binDir: string;
  private readonly statusOf: Record<ToolName, ToolStatus> = {
    ytDlp: { state: 'checking' },
    ffmpeg: { state: 'checking' },
  };
  private preparing: Promise<void> | null = null;

  constructor(private readonly options: ToolManagerOptions = {}) {
    this.dataDir = options.dataDir ?? helperDataDir();
    this.binDir = path.join(this.dataDir, 'bin');
  }

  get status() {
    return {
      ytDlp: { ...this.statusOf.ytDlp },
      ffmpeg: { ...this.statusOf.ffmpeg },
    };
  }

  get ready() {
    return (
      this.statusOf.ytDlp.state === 'ready' &&
      this.statusOf.ffmpeg.state === 'ready'
    );
  }

  get ytDlpBin() {
    return this.statusOf.ytDlp.binary || exe('yt-dlp');
  }

  get ffmpegBin() {
    return this.statusOf.ffmpeg.binary || exe('ffmpeg');
  }

  get ffprobeBin() {
    return this.statusOf.ffmpeg.probeBinary || exe('ffprobe');
  }

  /** Finds or installs both tools. Calls made while it runs share it. */
  prepare() {
    this.preparing ??= Promise.all([
      this.prepareYtDlp(),
      this.prepareFfmpeg(),
    ]).then(
      () => undefined,
      () => undefined
    );
    const current = this.preparing;
    void current.finally(() => {
      if (this.preparing === current) this.preparing = null;
    });
    return current;
  }

  /** Waits until both tools are ready or known to be missing. */
  async whenSettled() {
    if (this.preparing) await this.preparing;
  }

  private set(tool: ToolName, status: ToolStatus) {
    this.statusOf[tool] = status;
  }

  private log(message: string) {
    (this.options.log ?? console.log)(message);
  }

  private async readState(): Promise<StoredState> {
    try {
      return JSON.parse(
        await fs.readFile(path.join(this.dataDir, 'tools.json'), 'utf8')
      ) as StoredState;
    } catch {
      return {};
    }
  }

  private async writeState(state: StoredState) {
    await fs.mkdir(this.dataDir, { recursive: true });
    await fs.writeFile(
      path.join(this.dataDir, 'tools.json'),
      JSON.stringify(state, null, 2)
    );
  }

  private async tryBinary(
    binary: string,
    args: string[]
  ): Promise<string | null> {
    try {
      return await toolVersion(binary, args);
    } catch {
      return null;
    }
  }

  private async prepareYtDlp() {
    const fromSettings = this.options.ytDlpBin;
    if (fromSettings) {
      const version = await this.tryBinary(fromSettings, ['--version']);
      this.set(
        'ytDlp',
        version
          ? {
              state: 'ready',
              source: 'settings',
              binary: fromSettings,
              version,
            }
          : {
              state: 'missing',
              source: 'settings',
              binary: fromSettings,
              message: `YT_DLP_BIN is set to ${fromSettings}, but it does not run.`,
            }
      );
      return;
    }

    const asset = ytDlpAssetName();
    const managed = path.join(this.binDir, exe('yt-dlp'));
    if (asset) {
      const version = existsSync(managed)
        ? await this.tryBinary(managed, ['--version'])
        : null;
      if (version) {
        this.set('ytDlp', {
          state: 'ready',
          source: 'helper',
          binary: managed,
          version,
        });
        const stored = await this.readState();
        if (Date.now() - (stored.ytDlpCheckedAt ?? 0) > UPDATE_CHECK_MS) {
          void this.updateYtDlp(asset, managed).catch((error: unknown) =>
            this.log(`yt-dlp update check failed: ${String(error)}`)
          );
        }
        return;
      }
      try {
        await this.updateYtDlp(asset, managed);
        return;
      } catch (error) {
        this.log(`Could not install yt-dlp: ${String(error)}`);
      }
    }

    // Fallback: a yt-dlp the computer already has.
    const binary = exe('yt-dlp');
    const version = await this.tryBinary(binary, ['--version']);
    if (version) {
      this.set('ytDlp', {
        state: 'ready',
        source: 'computer',
        binary,
        version,
      });
      return;
    }
    this.set('ytDlp', {
      state: 'missing',
      message:
        'yt-dlp could not be downloaded. Check the internet connection, then press "Try again".',
    });
  }

  /** Installs or updates the managed yt-dlp from the latest release. */
  private async updateYtDlp(asset: string, managed: string) {
    const latest = await fetch(`${YT_DLP_RELEASES}/latest`, {
      redirect: 'manual',
      headers: { 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(30_000),
    });
    const tag = /\/tag\/([^/?#]+)$/.exec(
      latest.headers.get('location') || ''
    )?.[1];
    if (!tag) throw new Error('Could not find the latest yt-dlp release.');
    const sums = parseChecksums(
      await fetchText(`${YT_DLP_RELEASES}/download/${tag}/SHA2-256SUMS`)
    );
    const expected = sums.get(asset);
    if (!expected) throw new Error(`The release has no ${asset}.`);

    const upToDate =
      existsSync(managed) && (await fileSha256(managed)) === expected;
    if (!upToDate) {
      const hadOne = this.statusOf.ytDlp.state === 'ready';
      if (!hadOne) this.set('ytDlp', { state: 'downloading', progress: 0 });
      await fs.mkdir(this.binDir, { recursive: true });
      const fresh = `${managed}.new`;
      await downloadVerified(
        `${YT_DLP_RELEASES}/download/${tag}/${asset}`,
        fresh,
        expected,
        (progress) => {
          if (!hadOne) this.set('ytDlp', { state: 'downloading', progress });
        }
      );
      if (!isWindows) await fs.chmod(fresh, 0o755);
      await fs.rename(fresh, managed);
      this.log(`yt-dlp ${tag} installed.`);
    }
    const version = await toolVersion(managed, ['--version']);
    this.set('ytDlp', {
      state: 'ready',
      source: 'helper',
      binary: managed,
      version,
    });
    await this.writeState({
      ...(await this.readState()),
      ytDlpCheckedAt: Date.now(),
    });
  }

  private async prepareFfmpeg() {
    const fromSettings = this.options.ffmpegBin;
    const candidates: Array<[string, string, ToolSource]> = [];
    if (fromSettings) {
      candidates.push([
        fromSettings,
        this.options.ffprobeBin ||
          path.join(path.dirname(fromSettings), exe('ffprobe')),
        'settings',
      ]);
    } else {
      candidates.push([exe('ffmpeg'), exe('ffprobe'), 'computer']);
      const managedDir = path.join(this.binDir, 'ffmpeg');
      candidates.push([
        path.join(managedDir, exe('ffmpeg')),
        path.join(managedDir, exe('ffprobe')),
        'helper',
      ]);
    }

    for (const [binary, probeBinary, source] of candidates) {
      const version = await this.tryBinary(binary, ['-version']);
      const probe = version
        ? await this.tryBinary(probeBinary, ['-version'])
        : null;
      if (version && probe) {
        this.set('ffmpeg', {
          state: 'ready',
          source,
          binary,
          probeBinary,
          version: version.replace(/^ffmpeg version\s*/i, '').split(' ')[0],
        });
        return;
      }
    }
    if (fromSettings) {
      this.set('ffmpeg', {
        state: 'missing',
        source: 'settings',
        message: `FFMPEG_BIN is set to ${fromSettings}, but ffmpeg or ffprobe does not run.`,
      });
      return;
    }

    const target = ffmpegTarget();
    if (!target) {
      this.set('ffmpeg', {
        state: 'missing',
        message:
          process.platform === 'darwin'
            ? 'Install ffmpeg (for example with Homebrew: brew install ffmpeg), then press "Try again".'
            : 'Install ffmpeg from your system\'s software store, then press "Try again".',
      });
      return;
    }
    try {
      await this.installFfmpeg(target);
    } catch (error) {
      this.log(`Could not install ffmpeg: ${String(error)}`);
      this.set('ffmpeg', {
        state: 'missing',
        message:
          'ffmpeg could not be downloaded. Check the internet connection, then press "Try again".',
      });
    }
  }

  private async installFfmpeg(target: string) {
    this.set('ffmpeg', { state: 'downloading', progress: 0 });
    const sums = parseChecksums(
      await fetchText(`${FFMPEG_RELEASE}/checksums.sha256`)
    );
    const asset = pickFfmpegAsset([...sums.keys()], target);
    if (!asset) throw new Error(`No ffmpeg build for ${target}.`);

    const work = path.join(this.binDir, 'ffmpeg-download');
    await fs.rm(work, { recursive: true, force: true });
    await fs.mkdir(work, { recursive: true });
    const archive = path.join(work, asset);
    await downloadVerified(
      `${FFMPEG_RELEASE}/${asset}`,
      archive,
      sums.get(asset) as string,
      (progress) => this.set('ffmpeg', { state: 'downloading', progress })
    );
    this.set('ffmpeg', {
      state: 'downloading',
      progress: 1,
      message: 'Unpacking ffmpeg.',
    });
    // tar reads both .tar.xz and .zip (Windows 10 and newer ship bsdtar).
    // Windows' own tar: another tar earlier in PATH may not read zip files.
    const tar = isWindows
      ? path.join(
          process.env.SystemRoot || 'C:\\Windows',
          'System32',
          'tar.exe'
        )
      : 'tar';
    await runProcess(tar, ['-xf', archive, '-C', work], { cwd: work });

    const folder = asset.replace(/\.(zip|tar\.xz)$/, '');
    const unpackedBin = path.join(work, folder, 'bin');
    const managedDir = path.join(this.binDir, 'ffmpeg');
    await fs.rm(managedDir, { recursive: true, force: true });
    await fs.mkdir(managedDir, { recursive: true });
    for (const name of [exe('ffmpeg'), exe('ffprobe')]) {
      await fs.rename(
        path.join(unpackedBin, name),
        path.join(managedDir, name)
      );
    }
    await fs.rm(work, { recursive: true, force: true });

    const binary = path.join(managedDir, exe('ffmpeg'));
    const version = await toolVersion(binary, ['-version']);
    this.set('ffmpeg', {
      state: 'ready',
      source: 'helper',
      binary,
      probeBinary: path.join(managedDir, exe('ffprobe')),
      version: version.replace(/^ffmpeg version\s*/i, '').split(' ')[0],
    });
    this.log(`ffmpeg ${asset} installed.`);
  }
}
