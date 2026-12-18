import cors from 'cors';
import express from 'express';
import { existsSync, promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadEnvFile } from 'node:process';
import crypto from 'node:crypto';
import type {
  DownloadVideoRequest,
  DownloadVideoResponse,
  VideoEncoder,
  VideoTranscodePreset,
} from '../src/types/video.js';
import type {
  HelperCleanupResponse,
  HelperCreateJobResponse,
  HelperDependencyStatus,
  HelperHealthResponse,
  HelperJobStatus,
} from '../src/types/helper.js';
import { HELPER_API_VERSION } from '../src/types/helper.js';
import type { DetectedSource, SourcePlatform } from '../src/types/sources.js';
import { checkSourceUrl } from '../src/types/sources.js';
import { PRESET_TARGET_HEIGHT } from './pipeline/formats.js';
import { JOB_FOLDER_PREFIX, JobManager } from './jobs.js';
import {
  isAllowedHostHeader,
  isLoopbackOrigin,
  normalizeOrigin,
  OriginPolicy,
} from './origins.js';
import { SETUP_PAGE_CSP, SETUP_SCRIPT, setupPageHtml } from './setupPage.js';
import type { ToolStatus } from './tools.js';
import { helperDataDir, ToolManager } from './tools.js';
import { helperAnswers, logToFile, openInBrowser } from './desktop.js';

const OPEN_SETUP = process.argv.includes('--open-setup');
if (process.argv.includes('--log-to-file')) {
  logToFile(helperDataDir());
}

const helperEnvPath = new URL('./.env', import.meta.url);

if (existsSync(helperEnvPath)) {
  loadEnvFile(helperEnvPath);
}
// Installed helpers keep their settings next to the downloaded tools.
const userSettingsPath = path.join(helperDataDir(), 'settings.env');
if (existsSync(userSettingsPath)) {
  loadEnvFile(userSettingsPath);
}

const PORT = Number(process.env.PORT || 3001);
// Only this computer may use the helper. Set HOST to change that on purpose.
const HOST = process.env.HOST?.trim() || '127.0.0.1';
const DOWNLOAD_TTL_MS = Number(process.env.DOWNLOAD_TTL_MS || 1000 * 60 * 30);
const MAX_ACTIVE_JOBS = Number(process.env.MAX_ACTIVE_JOBS || 1);
const MAX_ACTIVE_DOWNLOADS = Number(process.env.MAX_ACTIVE_DOWNLOADS || 2);
const MAX_PREPARED_DOWNLOADS = Number(process.env.MAX_PREPARED_DOWNLOADS || 6);
const MAX_VIDEO_DURATION_SECONDS = Number(
  process.env.MAX_VIDEO_DURATION_SECONDS || 60 * 60 * 2
);
const YT_DLP_COOKIES_FILE = process.env.YT_DLP_COOKIES_FILE?.trim() || '';
const YT_DLP_COOKIES_FROM_BROWSER =
  process.env.YT_DLP_COOKIES_FROM_BROWSER?.trim() || '';
// yt-dlp needs a JavaScript runtime for YouTube; the helper's own Node works.
const YT_DLP_JS_RUNTIMES =
  process.env.YT_DLP_JS_RUNTIMES?.trim() || `node:${process.execPath}`;
const HELPER_VERSION = process.env.QVB_VERSION || 'development';
const APP_LINK = 'qortal://APP/Qortal-Video-Bridge';
const YT_DLP_REMOTE_COMPONENTS =
  process.env.YT_DLP_REMOTE_COMPONENTS?.trim() || '';
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || '')
  .split(',')
  .map((value) => value.trim())
  .filter(Boolean);

const ENCODERS: VideoEncoder[] = ['h264', 'av1'];
const PRESETS = Object.keys(PRESET_TARGET_HEIGHT) as VideoTranscodePreset[];

const normalizePreset = (value?: string): VideoTranscodePreset => {
  if (value && PRESETS.includes(value as VideoTranscodePreset)) {
    return value as VideoTranscodePreset;
  }
  const fallback = process.env.DEFAULT_TRANSCODE_PRESET?.trim();
  return fallback && PRESETS.includes(fallback as VideoTranscodePreset)
    ? (fallback as VideoTranscodePreset)
    : 'balanced';
};

const normalizeEncoder = (value?: string): VideoEncoder => {
  if (value && ENCODERS.includes(value as VideoEncoder)) {
    return value as VideoEncoder;
  }
  const fallback = process.env.DEFAULT_ENCODER?.trim();
  return fallback && ENCODERS.includes(fallback as VideoEncoder)
    ? (fallback as VideoEncoder)
    : 'h264';
};

const tools = new ToolManager({
  ytDlpBin: process.env.YT_DLP_BIN?.trim() || undefined,
  ffmpegBin: process.env.FFMPEG_BIN?.trim() || undefined,
  ffprobeBin: process.env.FFPROBE_BIN?.trim() || undefined,
});
const origins = new OriginPolicy(helperDataDir(), ALLOWED_ORIGINS);

const getYtDlpBaseArgs = (platform: SourcePlatform) => {
  const args: string[] = [];

  if (YT_DLP_JS_RUNTIMES) {
    args.push('--js-runtimes', YT_DLP_JS_RUNTIMES);
  }
  if (YT_DLP_REMOTE_COMPONENTS) {
    args.push('--remote-components', YT_DLP_REMOTE_COMPONENTS);
  }
  // yt-dlp merges and converts with ffmpeg; point it to the helper's copy.
  if (path.isAbsolute(tools.ffmpegBin)) {
    args.push('--ffmpeg-location', path.dirname(tools.ffmpegBin));
  }
  // Browser cookies are the creator's YouTube sign-in; other sites never see them.
  if (platform === 'youtube') {
    if (YT_DLP_COOKIES_FILE) {
      args.push('--cookies', YT_DLP_COOKIES_FILE);
    } else if (YT_DLP_COOKIES_FROM_BROWSER) {
      args.push('--cookies-from-browser', YT_DLP_COOKIES_FROM_BROWSER);
    }
  }

  return args;
};

const helperBaseUrl = `http://${HOST === '0.0.0.0' ? '127.0.0.1' : HOST}:${PORT}`;

const preparedDownloads = new Map<
  string,
  {
    directory: string;
    expiresAt: number;
    filePath: string;
    filename: string;
  }
>();

const removePreparedDownload = async (downloadId: string) => {
  const download = preparedDownloads.get(downloadId);
  if (!download) return false;
  preparedDownloads.delete(downloadId);
  await fs
    .rm(download.directory, { recursive: true, force: true })
    .catch(() => undefined);
  return true;
};

const jobs = new JobManager({
  get ytDlpBin() {
    return tools.ytDlpBin;
  },
  get ffmpegBin() {
    return tools.ffmpegBin;
  },
  get ffprobeBin() {
    return tools.ffprobeBin;
  },
  ytDlpBaseArgs: getYtDlpBaseArgs,
  maxActiveDownloads: MAX_ACTIVE_DOWNLOADS,
  maxActiveProcessing: MAX_ACTIVE_JOBS,
  maxVideoDurationSeconds: MAX_VIDEO_DURATION_SECONDS,
  retentionMs: DOWNLOAD_TTL_MS,
  helperBaseUrl,
  registerPreparedFile: (file) => {
    const downloadId = crypto.randomUUID();
    preparedDownloads.set(downloadId, {
      ...file,
      expiresAt: Date.now() + DOWNLOAD_TTL_MS,
    });
    setTimeout(() => {
      void removePreparedDownload(downloadId);
    }, DOWNLOAD_TTL_MS).unref();
    return downloadId;
  },
});

const toDependency = (tool: ToolStatus): HelperDependencyStatus => ({
  available: tool.state === 'ready',
  binary: tool.binary || '',
  state: tool.state,
  progress: tool.progress,
  version: tool.version,
  error: tool.state === 'ready' ? undefined : tool.message,
});

const getDependencyStatus = () => {
  const status = tools.status;
  return {
    ytDlp: toDependency(status.ytDlp),
    ffmpeg: toDependency(status.ffmpeg),
  };
};

const toolsNotReadyMessage = () => {
  const status = tools.status;
  const installing = (['ytDlp', 'ffmpeg'] as const).filter((name) =>
    ['checking', 'downloading'].includes(status[name].state)
  );
  if (installing.length > 0) {
    return 'The helper is still setting up its video tools. Try again in a minute.';
  }
  const missing = (['ytDlp', 'ffmpeg'] as const)
    .filter((name) => status[name].state === 'missing')
    .map((name) => (name === 'ytDlp' ? 'yt-dlp' : 'ffmpeg'));
  return `The helper is missing ${missing.join(' and ')}. Open ${helperBaseUrl} on this computer to fix it.`;
};

type JobRequestCheck =
  | {
      ok: true;
      source: DetectedSource;
      preset: VideoTranscodePreset;
      encoder: VideoEncoder;
    }
  | { ok: false; status: number; message: string };

const checkJobRequest = async (
  body: DownloadVideoRequest | undefined
): Promise<JobRequestCheck> => {
  const { address, name, publicKey, url } =
    body ?? ({} as DownloadVideoRequest);

  if (!url || !name || !address || !publicKey) {
    return {
      ok: false,
      status: 400,
      message: 'url, name, address, and publicKey are required.',
    };
  }
  const sourceCheck = checkSourceUrl(url);
  if (!sourceCheck.ok) {
    return { ok: false, status: 400, message: sourceCheck.reason };
  }
  if (preparedDownloads.size + jobs.unfinishedCount >= MAX_PREPARED_DOWNLOADS) {
    return {
      ok: false,
      status: 429,
      message:
        'The helper already holds the most videos it keeps at once. Publish or clear the prepared videos, then try again.',
    };
  }

  if (!tools.ready) {
    return { ok: false, status: 503, message: toolsNotReadyMessage() };
  }

  return {
    ok: true,
    source: sourceCheck.source,
    preset: normalizePreset(body?.transcodePreset),
    encoder: normalizeEncoder(body?.encoder),
  };
};

const app = express();

const hostIsLoopback = ['127.0.0.1', 'localhost', '::1'].includes(HOST);

// Refuse other host names: a web page cannot reach the helper by pointing
// its own domain at 127.0.0.1.
app.use((request, response, next) => {
  if (hostIsLoopback && !isAllowedHostHeader(request.headers.host, PORT)) {
    response.status(421).json({ message: 'Unknown host.' });
    return;
  }
  next();
});

// Pages on public addresses must ask before calling a local service
// (Chrome's Private Network Access); answer for the pages that are allowed.
app.use((request, response, next) => {
  const origin = request.headers.origin;
  if (
    origin &&
    request.method === 'OPTIONS' &&
    request.headers['access-control-request-private-network'] === 'true' &&
    origins.allows(origin)
  ) {
    response.setHeader('Access-Control-Allow-Private-Network', 'true');
  }
  next();
});

app.use(
  cors({
    origin(origin, callback) {
      if (!origin || origins.allows(origin)) {
        callback(null, true);
        return;
      }
      origins.noteRefused(origin);
      callback(null, false);
    },
  })
);

// A page whose origin is not allowed gets no CORS headers, so the browser
// hides the answer; refuse the request itself too.
app.use((request, response, next) => {
  const origin = request.headers.origin;
  if (origin && !origins.allows(origin)) {
    response.status(403).json({
      message: `This page (${origin}) may not use the helper. Allow it on ${helperBaseUrl} if it is your Qortal node.`,
    });
    return;
  }
  next();
});
app.use(express.json({ limit: '2mb' }));
app.use((_request, response, next) => {
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Referrer-Policy', 'same-origin');
  response.setHeader('Cache-Control', 'no-store');
  next();
});

app.get(
  '/health',
  async (_request, response: express.Response<HelperHealthResponse>) => {
    const dependencies = getDependencyStatus();

    response.json({
      ok: dependencies.ytDlp.available && dependencies.ffmpeg.available,
      apiVersion: HELPER_API_VERSION,
      mode: 'local',
      helperVersion: HELPER_VERSION,
      setupUrl: helperBaseUrl,
      port: PORT,
      helperUrl: helperBaseUrl,
      preparedDownloads: preparedDownloads.size,
      activeJobs: jobs.activeCount,
      queuedJobs: jobs.waitingCount,
      maxVideoDurationSeconds: MAX_VIDEO_DURATION_SECONDS,
      defaultPreset: normalizePreset(),
      availablePresets: PRESETS,
      defaultEncoder: normalizeEncoder(),
      availableEncoders: ENCODERS,
      dependencies,
    });
  }
);

/** Setup actions may only come from the helper's own page. */
const fromSetupPage = (request: { headers: express.Request['headers'] }) => {
  const origin = normalizeOrigin(request.headers.origin || '');
  return Boolean(
    origin && isLoopbackOrigin(origin) && new URL(origin).port === String(PORT)
  );
};

app.get('/', (_request, response) => {
  response.setHeader('Content-Security-Policy', SETUP_PAGE_CSP);
  response.type('html').send(setupPageHtml(APP_LINK));
});

app.get('/setup.js', (_request, response) => {
  response.type('application/javascript').send(SETUP_SCRIPT);
});

app.get('/setup/status', (_request, response) => {
  response.json({
    helperVersion: HELPER_VERSION,
    tools: tools.status,
    origins: origins.summary,
  });
});

app.post('/setup/tools/retry', (request, response) => {
  if (!fromSetupPage(request)) {
    response.status(403).json({ message: 'Use the helper page.' });
    return;
  }
  void tools.prepare();
  response.json({ success: true });
});

app.post(
  '/setup/origins',
  async (
    request: express.Request<
      unknown,
      unknown,
      { origin?: string; allow?: boolean }
    >,
    response
  ) => {
    if (!fromSetupPage(request)) {
      response.status(403).json({ message: 'Use the helper page.' });
      return;
    }
    const origin = request.body?.origin || '';
    const changed = request.body?.allow
      ? await origins.approve(origin)
      : await origins.revoke(origin);
    response.status(changed ? 200 : 400).json({ success: changed });
  }
);

app.post(
  '/cleanup',
  async (_request, response: express.Response<HelperCleanupResponse>) => {
    const ids = [...preparedDownloads.keys()];
    await Promise.all(ids.map((id) => removePreparedDownload(id)));
    response.json({ success: true, clearedPreparedDownloads: ids.length });
  }
);

app.get('/downloaded/:downloadId', (request, response) => {
  const download = preparedDownloads.get(request.params.downloadId);

  if (!download) {
    response.status(404).json({
      message: 'Prepared download not found or it has expired.',
    });
    return;
  }

  response.setHeader('Content-Type', 'video/mp4');
  response.sendFile(download.filePath);
});

app.delete('/downloaded/:downloadId', async (request, response) => {
  const removed = await removePreparedDownload(request.params.downloadId);

  if (!removed) {
    response.status(404).json({
      message: 'Prepared download not found or it has already been deleted.',
    });
    return;
  }

  response.json({ success: true });
});

app.post(
  '/jobs',
  async (
    request: express.Request<unknown, unknown, DownloadVideoRequest>,
    response: express.Response<HelperCreateJobResponse | { message: string }>
  ) => {
    const check = await checkJobRequest(request.body);
    if (!check.ok) {
      response.status(check.status).json({ message: check.message });
      return;
    }

    const jobId = jobs.create(
      request.body,
      check.source,
      check.preset,
      check.encoder
    );
    response.status(202).json({ jobId });
  }
);

app.get(
  '/jobs/:jobId',
  (
    request: express.Request<{ jobId: string }>,
    response: express.Response<HelperJobStatus | { message: string }>
  ) => {
    const status = jobs.get(request.params.jobId);
    if (!status) {
      response.status(404).json({ message: 'Job not found or expired.' });
      return;
    }
    response.json(status);
  }
);

app.delete('/jobs/:jobId', (request, response) => {
  const cancelled = jobs.cancel(request.params.jobId);
  response.status(cancelled ? 200 : 404).json({ success: cancelled });
});

/** API version 1: one request that returns when the video is ready. */
app.post(
  '/download',
  async (
    request: express.Request<unknown, unknown, DownloadVideoRequest>,
    response: express.Response<DownloadVideoResponse | { message: string }>
  ) => {
    const check = await checkJobRequest(request.body);
    if (!check.ok) {
      response.status(check.status).json({ message: check.message });
      return;
    }

    const jobId = jobs.create(
      request.body,
      check.source,
      check.preset,
      check.encoder
    );
    const status = await jobs.wait(jobId);

    if (status?.phase === 'ready' && status.result) {
      response.json(status.result);
      return;
    }
    response
      .status(500)
      .json({ message: status?.error || 'Video processing failed.' });
  }
);

void origins.load();
void tools.prepare().then(() => {
  const status = tools.status;
  for (const [name, tool] of Object.entries(status)) {
    console.log(
      `${name}: ${tool.state}${tool.version ? ` ${tool.version}` : ''}${
        tool.source ? ` (${tool.source})` : ''
      }${tool.message ? ` — ${tool.message}` : ''}`
    );
  }
});

/** Remove files a previous helper run left behind after it was stopped. */
const removeStaleWorkFolders = async () => {
  const tmp = os.tmpdir();
  const entries = await fs.readdir(tmp).catch(() => [] as string[]);
  await Promise.all(
    entries
      .filter((entry) => entry.startsWith(JOB_FOLDER_PREFIX))
      .map(async (entry) => {
        const folder = path.join(tmp, entry);
        const stat = await fs.stat(folder).catch(() => null);
        if (stat && Date.now() - stat.mtimeMs > DOWNLOAD_TTL_MS) {
          await fs
            .rm(folder, { recursive: true, force: true })
            .catch(() => undefined);
        }
      })
  );
};
void removeStaleWorkFolders();

// Express 5 calls this on errors too, such as a port that is already taken.
app.listen(PORT, HOST, (error?: Error) => {
  if (error) {
    const inUse = (error as NodeJS.ErrnoException).code === 'EADDRINUSE';
    if (inUse && OPEN_SETUP) {
      // The app menu entry: the helper already runs, so just show its page.
      void helperAnswers(helperBaseUrl).then((answers) => {
        if (answers) openInBrowser(helperBaseUrl);
        else
          console.error(
            `Port ${PORT} is used by another program, so the helper cannot start.`
          );
        setTimeout(() => process.exit(answers ? 0 : 1), 500);
      });
      return;
    }
    console.error(
      inUse
        ? `Port ${PORT} is already in use. Another helper may already be running: open ${helperBaseUrl}/health to check.`
        : `The helper could not start: ${error.message}`
    );
    process.exit(1);
  }
  console.log(
    `Qortal Video Bridge helper ${HELPER_VERSION} listening on ${helperBaseUrl}`
  );
  if (OPEN_SETUP) openInBrowser(helperBaseUrl);
});
