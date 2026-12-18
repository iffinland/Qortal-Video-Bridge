import crypto from 'node:crypto';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { HelperJobPhase, HelperJobStatus } from '../src/types/helper.js';
import type {
  DownloadVideoRequest,
  DownloadVideoResponse,
  VideoEncoder,
  VideoTranscodePreset,
} from '../src/types/video.js';
import type { DetectedSource, SourcePlatform } from '../src/types/sources.js';
import { PLATFORM_LABELS } from '../src/types/sources.js';
import { buildIdentifier } from '../src/types/video.js';
import { buildFormatArgs, PRESET_TARGET_HEIGHT } from './pipeline/formats.js';
import type { YtDlpInfo } from './pipeline/metadata.js';
import { mapSourceInfo } from './pipeline/metadata.js';
import { buildFfmpegArgs, planProcessing } from './pipeline/plan.js';
import { ffprobeArgs, parseFfprobeJson } from './pipeline/probe.js';
import {
  parseFfmpegProgress,
  parseYtDlpProgress,
  ytDlpProgressArgs,
} from './pipeline/progress.js';
import {
  EXTRACT_ATTEMPTS,
  EXTRACT_MAX_BYTES,
  extractTimestamps,
  frameSeekSeconds,
  THUMBNAIL_ATTEMPTS,
  THUMBNAIL_MAX_BYTES,
  thumbnailArgs,
} from './pipeline/thumbnail.js';
import { ProcessError, runProcess, Semaphore } from './process.js';

export interface JobManagerConfig {
  ytDlpBin: string;
  ffmpegBin: string;
  ffprobeBin: string;
  /** Site-specific yt-dlp arguments, such as cookies for YouTube only. */
  ytDlpBaseArgs: (platform: SourcePlatform) => string[];
  maxActiveDownloads: number;
  maxActiveProcessing: number;
  maxVideoDurationSeconds: number;
  /** How long a finished job and its file are kept. */
  retentionMs: number;
  /** Registers the prepared file and returns the id it is served under. */
  registerPreparedFile: (file: {
    directory: string;
    filePath: string;
    filename: string;
  }) => string;
  helperBaseUrl: string;
}

interface JobRecord {
  status: HelperJobStatus;
  request: DownloadVideoRequest;
  source: DetectedSource;
  preset: VideoTranscodePreset;
  encoder: VideoEncoder;
  controller: AbortController;
  directory?: string;
  finishedAt?: number;
  done: Promise<HelperJobStatus>;
}

/** Work folders in the temp directory start with this. */
export const JOB_FOLDER_PREFIX = 'qvb-';

const FINISHED: HelperJobPhase[] = ['ready', 'error', 'cancelled'];

export const isFinishedPhase = (phase: HelperJobPhase) =>
  FINISHED.includes(phase);

export class JobManager {
  private readonly jobs = new Map<string, JobRecord>();
  private readonly downloads: Semaphore;
  private readonly processing: Semaphore;

  constructor(private readonly config: JobManagerConfig) {
    this.downloads = new Semaphore(config.maxActiveDownloads);
    this.processing = new Semaphore(config.maxActiveProcessing);
  }

  get activeCount() {
    return this.downloads.activeCount + this.processing.activeCount;
  }

  get unfinishedCount() {
    return [...this.jobs.values()].filter(
      (job) => !isFinishedPhase(job.status.phase)
    ).length;
  }

  get waitingCount() {
    return [...this.jobs.values()].filter(
      (job) => job.status.phase === 'queued'
    ).length;
  }

  create(
    request: DownloadVideoRequest,
    source: DetectedSource,
    preset: VideoTranscodePreset,
    encoder: VideoEncoder
  ): string {
    const jobId = crypto.randomUUID();
    const controller = new AbortController();
    const record = {
      status: {
        jobId,
        phase: 'queued',
        progress: null,
        message: 'Waiting for a free download slot.',
      },
      request,
      source,
      preset,
      encoder,
      controller,
    } as JobRecord;

    record.done = this.run(record);
    this.jobs.set(jobId, record);
    return jobId;
  }

  get(jobId: string): HelperJobStatus | undefined {
    return this.jobs.get(jobId)?.status;
  }

  wait(jobId: string): Promise<HelperJobStatus> | undefined {
    return this.jobs.get(jobId)?.done;
  }

  cancel(jobId: string): boolean {
    const record = this.jobs.get(jobId);
    if (!record || isFinishedPhase(record.status.phase)) return false;
    record.controller.abort(new Error('Cancelled by the user.'));
    return true;
  }

  /** Forget the job; its prepared file has its own lifetime. */
  forget(jobId: string) {
    this.jobs.delete(jobId);
  }

  private update(record: JobRecord, patch: Partial<HelperJobStatus>) {
    record.status = { ...record.status, ...patch };
  }

  private async run(record: JobRecord): Promise<HelperJobStatus> {
    const { signal } = record.controller;
    const { request } = record;
    const identifier = request.identifier || buildIdentifier(request.url);

    try {
      record.directory = await fs.mkdtemp(
        path.join(
          os.tmpdir(),
          `${JOB_FOLDER_PREFIX}${identifier.slice(0, 40)}-`
        )
      );

      await this.downloads.acquire(signal);
      let sourcePath: string;
      let info: YtDlpInfo;
      try {
        ({ sourcePath, info } = await this.download(record));
      } finally {
        this.downloads.release();
      }

      this.update(record, {
        phase: 'queued',
        progress: null,
        message: 'Downloaded. Waiting for a free processing slot.',
      });
      await this.processing.acquire(signal);
      let outputPath: string;
      let durationSeconds: number;
      try {
        ({ outputPath, durationSeconds } = await this.process(
          record,
          sourcePath,
          identifier,
          info
        ));
      } finally {
        this.processing.release();
      }

      await fs.rm(sourcePath, { force: true }).catch(() => undefined);
      const thumbnailDataUrl = await this.makeThumbnail(
        record,
        outputPath,
        durationSeconds
      );
      const qtubeExtracts = request.qtube
        ? await this.makeExtracts(record, outputPath, durationSeconds)
        : undefined;
      const fileSize = (await fs.stat(outputPath)).size;
      const filename = path.basename(outputPath);
      const downloadId = this.config.registerPreparedFile({
        directory: record.directory,
        filePath: outputPath,
        filename,
      });
      // The prepared-file registry owns the directory from here on.
      record.directory = undefined;

      this.update(record, {
        phase: 'ready',
        progress: 1,
        message:
          'Video prepared locally. Approve the Qortal publish request to continue.',
        result: this.buildResult(
          record,
          identifier,
          info,
          downloadId,
          filename,
          thumbnailDataUrl,
          fileSize,
          qtubeExtracts
        ),
      });
    } catch (caughtError) {
      const cancelled = signal.aborted;
      this.update(record, {
        phase: cancelled ? 'cancelled' : 'error',
        progress: null,
        message: cancelled ? 'Cancelled.' : 'Video processing failed.',
        error: cancelled ? undefined : friendlyError(caughtError),
      });
      if (record.directory) {
        await fs
          .rm(record.directory, { recursive: true, force: true })
          .catch(() => undefined);
      }
    } finally {
      record.finishedAt = Date.now();
      setTimeout(
        () => this.forget(record.status.jobId),
        this.config.retentionMs
      ).unref();
    }

    return record.status;
  }

  private async download(record: JobRecord) {
    const directory = record.directory as string;
    const targetHeight = PRESET_TARGET_HEIGHT[record.preset];
    const maxDuration = this.config.maxVideoDurationSeconds;
    const args = [
      ...this.config.ytDlpBaseArgs(record.source.platform),
      '--no-playlist',
      ...buildFormatArgs(targetHeight, record.encoder),
      '--merge-output-format',
      'mp4',
      '--match-filters',
      `duration<=?${maxDuration} & !is_live`,
      '--write-info-json',
      '--no-write-playlist-metafiles',
      '--write-thumbnail',
      '--convert-thumbnails',
      'jpg',
      '-o',
      'source.%(ext)s',
      '--print',
      'after_move:QVBFILE %(filepath)s',
      ...ytDlpProgressArgs(),
      record.request.url,
    ];

    let lastError: unknown = null;
    for (
      let attempt = 1;
      attempt <= DOWNLOAD_RETRY_DELAYS_MS.length + 1;
      attempt += 1
    ) {
      if (attempt > 1) {
        // Sites such as Rumble refuse a request now and then; a short wait
        // before the next try usually gets through.
        this.update(record, {
          phase: 'downloading',
          progress: 0,
          message: 'The download failed. Trying again in a moment.',
        });
        await waitFor(
          DOWNLOAD_RETRY_DELAYS_MS[attempt - 2],
          record.controller.signal
        );
      }
      this.update(record, {
        phase: 'downloading',
        progress: 0,
        message:
          attempt === 1
            ? `Downloading the video from ${PLATFORM_LABELS[record.source.platform]}.`
            : `Trying the download again (attempt ${attempt}).`,
      });

      let filePath = '';
      try {
        await runProcess(this.config.ytDlpBin, args, {
          cwd: directory,
          signal: record.controller.signal,
          onLine: (line) => {
            if (line.startsWith('QVBFILE ')) {
              filePath = line.slice('QVBFILE '.length).trim();
              return;
            }
            const fraction = parseYtDlpProgress(line);
            if (fraction !== null) {
              this.update(record, { progress: fraction });
            }
          },
        });
      } catch (caughtError) {
        if (record.controller.signal.aborted) throw caughtError;
        lastError = caughtError;
        continue;
      }

      if (!filePath) {
        throw new Error(
          `The video was skipped. It may be a live stream or longer than ${Math.floor(
            maxDuration / 60
          )} minutes, the limit of this helper.`
        );
      }

      const info = await readInfoJson(directory);
      return { sourcePath: filePath, info };
    }

    throw lastError instanceof Error
      ? lastError
      : new Error('Could not download the video.');
  }

  private async process(
    record: JobRecord,
    sourcePath: string,
    identifier: string,
    info: YtDlpInfo
  ) {
    const directory = record.directory as string;
    const targetHeight = PRESET_TARGET_HEIGHT[record.preset];
    const { stdout } = await runProcess(
      this.config.ffprobeBin,
      ffprobeArgs(sourcePath),
      { cwd: directory, signal: record.controller.signal }
    );
    const probe = parseFfprobeJson(stdout);
    const plan = planProcessing({
      probe,
      targetHeight,
      encoder: record.encoder,
      preset: record.preset,
    });

    this.update(record, {
      phase: 'processing',
      progress: 0,
      processing: plan.mode,
      message:
        plan.mode === 'copy'
          ? 'The source is already in the right format. Packing it without re-encoding.'
          : plan.mode === 'audio-only'
            ? 'Converting only the audio track.'
            : record.encoder === 'av1'
              ? 'Converting the video to AV1. This takes a while.'
              : 'Converting the video.',
    });
    console.log(
      `[job ${record.status.jobId}] ${plan.mode}${
        plan.reasons.length ? `: ${plan.reasons.join(', ')}` : ''
      }`
    );

    const outputPath = path.join(directory, `${identifier}.mp4`);
    await runProcess(
      this.config.ffmpegBin,
      buildFfmpegArgs({
        input: sourcePath,
        output: outputPath,
        plan,
        probe,
        targetHeight,
        encoder: record.encoder,
        preset: record.preset,
        title: info.title,
      }),
      {
        cwd: directory,
        signal: record.controller.signal,
        onLine: (line, stream) => {
          if (stream !== 'stdout') return;
          const fraction = parseFfmpegProgress(line, probe.durationSeconds);
          if (fraction !== null) this.update(record, { progress: fraction });
        },
      }
    );

    return { outputPath, durationSeconds: probe.durationSeconds };
  }

  /**
   * A small JPEG as a data URL: the source site's thumbnail when yt-dlp got
   * one, else a frame of the video. Null when neither works; it is optional.
   */
  private async makeThumbnail(
    record: JobRecord,
    videoPath: string,
    durationSeconds: number
  ): Promise<string | null> {
    const directory = path.dirname(videoPath);
    const sourceImage = path.join(directory, 'source.jpg');
    const output = path.join(directory, 'thumbnail.jpg');
    const hasSourceImage = await fs
      .stat(sourceImage)
      .then((stat) => stat.size > 0)
      .catch(() => false);

    try {
      for (const attempt of THUMBNAIL_ATTEMPTS) {
        await runProcess(
          this.config.ffmpegBin,
          hasSourceImage
            ? thumbnailArgs(sourceImage, output, attempt)
            : thumbnailArgs(
                videoPath,
                output,
                attempt,
                frameSeekSeconds(durationSeconds)
              ),
          { cwd: directory, signal: record.controller.signal }
        );
        const bytes = await fs.readFile(output);
        if (bytes.length <= THUMBNAIL_MAX_BYTES) {
          return `data:image/jpeg;base64,${bytes.toString('base64')}`;
        }
      }
    } catch (caughtError) {
      console.warn(
        `[job ${record.status.jobId}] no thumbnail: ${
          caughtError instanceof Error ? caughtError.message : caughtError
        }`
      );
    } finally {
      await fs.rm(sourceImage, { force: true }).catch(() => undefined);
      await fs.rm(output, { force: true }).catch(() => undefined);
    }
    return null;
  }

  /** Hover preview frames for Q-Tube; frames that fail are left out. */
  private async makeExtracts(
    record: JobRecord,
    videoPath: string,
    durationSeconds: number
  ): Promise<string[]> {
    const directory = path.dirname(videoPath);
    const output = path.join(directory, 'extract.jpg');
    const extracts: string[] = [];

    this.update(record, { message: 'Making the Q-Tube preview frames.' });
    for (const seconds of extractTimestamps(durationSeconds)) {
      for (const attempt of EXTRACT_ATTEMPTS) {
        try {
          await runProcess(
            this.config.ffmpegBin,
            thumbnailArgs(videoPath, output, attempt, seconds),
            { cwd: directory, signal: record.controller.signal }
          );
          const bytes = await fs.readFile(output);
          if (bytes.length <= EXTRACT_MAX_BYTES) {
            extracts.push(`data:image/jpeg;base64,${bytes.toString('base64')}`);
            break;
          }
        } catch (caughtError) {
          if (record.controller.signal.aborted) throw caughtError;
          break;
        }
      }
    }
    await fs.rm(output, { force: true }).catch(() => undefined);
    return extracts;
  }

  private buildResult(
    record: JobRecord,
    identifier: string,
    info: YtDlpInfo,
    downloadId: string,
    filename: string,
    thumbnailDataUrl: string | null,
    fileSize: number,
    qtubeExtracts?: string[]
  ): DownloadVideoResponse {
    const { request } = record;
    const fromSource = mapSourceInfo(info, record.source, identifier);
    return {
      success: true,
      message:
        'Video prepared locally. Approve the Qortal publish request to continue.',
      identifier,
      downloadId,
      downloadUrl: `${this.config.helperBaseUrl}/downloaded/${downloadId}`,
      fileSize,
      qtubeExtracts,
      qdnUrl: `/arbitrary/VIDEO/${request.name}/${identifier}`,
      videoMetadata: {
        ...fromSource,
        videoId: info.id || identifier,
        sourceUrl: request.url,
        identifier,
        thumbnailUrl: thumbnailDataUrl ?? fromSource.sourceThumbnailUrl,
        encoder: record.encoder,
        transcodePreset: record.preset,
        stats: { likes: 0, shares: 0, tips: 0 },
        publisher: {
          name: request.name,
          address: request.address,
          publicKey: request.publicKey,
        },
        qdn: { service: 'VIDEO', name: request.name, identifier },
        createdAt: new Date().toISOString(),
        localFilename: filename,
      },
    };
  }
}

export const DOWNLOAD_RETRY_DELAYS_MS = [3_000, 8_000];

const waitFor = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal.aborted) {
      reject(signal.reason);
      return;
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });

const readInfoJson = async (directory: string): Promise<YtDlpInfo> => {
  const files = await fs.readdir(directory);
  const infoFile = files.find((file) => file.endsWith('.info.json'));
  if (!infoFile) return {};
  const fullPath = path.join(directory, infoFile);
  try {
    return JSON.parse(await fs.readFile(fullPath, 'utf8')) as YtDlpInfo;
  } catch {
    return {};
  } finally {
    await fs.rm(fullPath, { force: true }).catch(() => undefined);
  }
};

const friendlyError = (caughtError: unknown) => {
  const message =
    caughtError instanceof Error ? caughtError.message : String(caughtError);

  if (/Sign in to confirm|not a bot/i.test(message)) {
    return 'YouTube asks for a sign-in check. Set browser cookies for the helper and try again.';
  }
  if (
    /Unsupported URL|No video formats found|no suitable formats/i.test(message)
  ) {
    return 'No video was found at this link, or this site is not supported.';
  }
  if (/HTTP Error 403|HTTP Error 429/i.test(message)) {
    return 'The video site refused the download. It may be blocking programs or need a sign-in. Try again later.';
  }
  if (/Private video|members-only|This video is unavailable/i.test(message)) {
    return 'This video is private, members-only or unavailable.';
  }
  if ((caughtError as NodeJS.ErrnoException)?.code === 'ENOENT') {
    return 'A required program (yt-dlp, ffmpeg or ffprobe) was not found.';
  }
  if (caughtError instanceof ProcessError && !message) {
    return `A helper tool failed (exit code ${caughtError.code}).`;
  }
  return message;
};
