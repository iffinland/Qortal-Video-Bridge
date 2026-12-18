import cors from 'cors';
import express from 'express';
import { accessSync, constants, existsSync, promises as fs } from 'node:fs';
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
import { runProcess } from './process.js';

const helperEnvPath = new URL('./.env', import.meta.url);

if (existsSync(helperEnvPath)) {
  loadEnvFile(helperEnvPath);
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
const YT_DLP_JS_RUNTIMES = process.env.YT_DLP_JS_RUNTIMES?.trim() || 'node';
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

const bundledYtDlpPath = path.resolve(
  process.cwd(),
  'node_modules/youtube-dl-exec/bin/yt-dlp'
);

const resolveYtDlpBinary = () => {
  if (process.env.YT_DLP_BIN?.trim()) {
    return process.env.YT_DLP_BIN.trim();
  }
  try {
    accessSync(bundledYtDlpPath, constants.X_OK);
    return bundledYtDlpPath;
  } catch {
    return 'yt-dlp';
  }
};

const FFMPEG_BIN = process.env.FFMPEG_BIN?.trim() || 'ffmpeg';
const FFPROBE_BIN =
  process.env.FFPROBE_BIN?.trim() ||
  (FFMPEG_BIN.includes('/')
    ? path.join(path.dirname(FFMPEG_BIN), 'ffprobe')
    : 'ffprobe');
const YT_DLP_BIN = resolveYtDlpBinary();

const getYtDlpBaseArgs = (platform: SourcePlatform) => {
  const args: string[] = [];

  if (YT_DLP_JS_RUNTIMES) {
    args.push('--js-runtimes', YT_DLP_JS_RUNTIMES);
  }
  if (YT_DLP_REMOTE_COMPONENTS) {
    args.push('--remote-components', YT_DLP_REMOTE_COMPONENTS);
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
  ytDlpBin: YT_DLP_BIN,
  ffmpegBin: FFMPEG_BIN,
  ffprobeBin: FFPROBE_BIN,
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

const checkBinary = async (
  binary: string,
  args: string[]
): Promise<HelperDependencyStatus> => {
  try {
    await runProcess(binary, args, { cwd: process.cwd() });
    return { available: true, binary };
  } catch (caughtError) {
    return {
      available: false,
      binary,
      error:
        caughtError instanceof Error
          ? caughtError.message
          : `Could not execute ${binary}.`,
    };
  }
};

let dependencyCache: {
  at: number;
  value: HelperHealthResponse['dependencies'];
} | null = null;
const DEPENDENCY_CACHE_MS = 60_000;

const getDependencyStatus = async (force = false) => {
  if (
    !force &&
    dependencyCache &&
    Date.now() - dependencyCache.at < DEPENDENCY_CACHE_MS
  ) {
    return dependencyCache.value;
  }
  const [ytDlp, ffmpeg, ffprobe] = await Promise.all([
    checkBinary(YT_DLP_BIN, ['--version']),
    checkBinary(FFMPEG_BIN, ['-version']),
    checkBinary(FFPROBE_BIN, ['-version']),
  ]);
  // ffprobe ships with ffmpeg; report a missing ffprobe as an ffmpeg problem.
  const value = {
    ytDlp,
    ffmpeg: ffprobe.available
      ? ffmpeg
      : { ...ffprobe, error: `ffprobe is missing: ${ffprobe.error || ''}` },
  };
  dependencyCache = { at: Date.now(), value };
  return value;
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

  const dependencies = await getDependencyStatus();
  if (!dependencies.ytDlp.available) {
    return {
      ok: false,
      status: 503,
      message:
        `yt-dlp is not available. ${dependencies.ytDlp.error || ''}`.trim(),
    };
  }
  if (!dependencies.ffmpeg.available) {
    return {
      ok: false,
      status: 503,
      message:
        `ffmpeg is not available. ${dependencies.ffmpeg.error || ''}`.trim(),
    };
  }

  return {
    ok: true,
    source: sourceCheck.source,
    preset: normalizePreset(body?.transcodePreset),
    encoder: normalizeEncoder(body?.encoder),
  };
};

const app = express();

app.use(
  cors({
    origin(origin, callback) {
      if (
        !origin ||
        ALLOWED_ORIGINS.length === 0 ||
        ALLOWED_ORIGINS.includes(origin)
      ) {
        callback(null, true);
        return;
      }

      callback(new Error('Origin is not allowed by helper CORS policy.'));
    },
  })
);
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
    const dependencies = await getDependencyStatus();

    response.json({
      ok: dependencies.ytDlp.available && dependencies.ffmpeg.available,
      apiVersion: HELPER_API_VERSION,
      mode: 'local',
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

void getDependencyStatus(true).then((dependencies) => {
  if (!dependencies.ytDlp.available) {
    console.warn(`yt-dlp unavailable at startup: ${dependencies.ytDlp.error}`);
  }
  if (!dependencies.ffmpeg.available) {
    console.warn(`ffmpeg unavailable at startup: ${dependencies.ffmpeg.error}`);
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
    console.error(
      inUse
        ? `Port ${PORT} is already in use. Another helper may already be running: open ${helperBaseUrl}/health to check.`
        : `The helper could not start: ${error.message}`
    );
    process.exit(1);
  }
  console.log(
    `Video helper listening on ${helperBaseUrl} (local creator mode)`
  );
});
