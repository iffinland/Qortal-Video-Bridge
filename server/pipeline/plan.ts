import type { HelperProcessingMode } from '../../src/types/helper.js';
import type {
  VideoEncoder,
  VideoTranscodePreset,
} from '../../src/types/video.js';
import type { MediaProbe } from './probe.js';

/** QDN accepts resources up to 2 GiB. */
export const QDN_MAX_RESOURCE_BYTES = 2048 * 1024 * 1024;

/** Smallest video bitrate worth publishing when a long video must fit the limit. */
const MIN_BUDGET_KBPS = 150;

interface EncoderSettings {
  quality: number;
  maxKbps: number;
  audioKbps: number;
}

const H264_SETTINGS: Record<VideoTranscodePreset, EncoderSettings> = {
  small: { quality: 26, maxKbps: 800, audioKbps: 96 },
  balanced: { quality: 24, maxKbps: 1600, audioKbps: 128 },
  'high-quality': { quality: 22, maxKbps: 3200, audioKbps: 128 },
};

const AV1_SETTINGS: Record<VideoTranscodePreset, EncoderSettings> = {
  small: { quality: 40, maxKbps: 600, audioKbps: 64 },
  balanced: { quality: 36, maxKbps: 1200, audioKbps: 96 },
  'high-quality': { quality: 32, maxKbps: 2400, audioKbps: 128 },
};

export const encoderSettings = (
  encoder: VideoEncoder,
  preset: VideoTranscodePreset
) => (encoder === 'av1' ? AV1_SETTINGS : H264_SETTINGS)[preset];

export interface ProcessingPlan {
  mode: HelperProcessingMode;
  video: 'copy' | 'encode';
  audio: 'copy' | 'encode' | 'none';
  /** Lower video bitrate ceiling, set when the file must shrink to fit QDN. */
  budgetKbps?: number;
  reasons: string[];
}

interface PlanInput {
  probe: MediaProbe;
  targetHeight: number;
  encoder: VideoEncoder;
  preset: VideoTranscodePreset;
  maxBytes?: number;
}

const shortSide = (probe: MediaProbe) =>
  Math.min(probe.width ?? Infinity, probe.height ?? Infinity);

const audioFits = (encoder: VideoEncoder, codec: string) =>
  codec === 'aac' || (encoder === 'av1' && codec === 'opus');

/**
 * Decide the cheapest processing that still gives a browser-playable MP4 of
 * the requested size: copy the streams when they already fit, re-encode only
 * the audio when only the audio is wrong, and re-encode the video otherwise.
 */
export const planProcessing = ({
  probe,
  targetHeight,
  encoder,
  preset,
  maxBytes = QDN_MAX_RESOURCE_BYTES,
}: PlanInput): ProcessingPlan => {
  if (!probe.videoCodec) {
    throw new Error('The downloaded file has no video stream.');
  }

  const reasons: string[] = [];
  const wantedVideo = encoder === 'av1' ? 'av1' : 'h264';

  if (probe.videoCodec !== wantedVideo) {
    reasons.push(`video codec ${probe.videoCodec}, wanted ${wantedVideo}`);
  }
  if (probe.pixFmt && probe.pixFmt !== 'yuv420p') {
    reasons.push(`pixel format ${probe.pixFmt}`);
  }
  if (shortSide(probe) > targetHeight + 8) {
    reasons.push(`frame ${probe.width}x${probe.height} above ${targetHeight}p`);
  }

  let budgetKbps: number | undefined;
  if (probe.sizeBytes > maxBytes) {
    reasons.push('file larger than the QDN limit');
    const settings = encoderSettings(encoder, preset);
    const duration = probe.durationSeconds || 1;
    const totalKbps = Math.floor((maxBytes * 8 * 0.92) / duration / 1000);
    budgetKbps = totalKbps - settings.audioKbps;

    if (budgetKbps < MIN_BUDGET_KBPS) {
      throw new Error(
        'This video is too long to fit the 2 GB QDN limit at a watchable quality.'
      );
    }
    if (budgetKbps >= settings.maxKbps) {
      budgetKbps = undefined;
    }
  }

  const videoAction = reasons.length ? 'encode' : 'copy';
  const audioAction = !probe.audioCodec
    ? 'none'
    : audioFits(encoder, probe.audioCodec)
      ? 'copy'
      : 'encode';

  if (videoAction === 'copy' && audioAction === 'encode') {
    reasons.push(`audio codec ${probe.audioCodec}`);
  }

  return {
    mode:
      videoAction === 'encode'
        ? 'transcode'
        : audioAction === 'encode'
          ? 'audio-only'
          : 'copy',
    video: videoAction,
    audio: audioAction,
    budgetKbps,
    reasons,
  };
};

/** Scale the shorter side down to the target; keep even frame sizes. */
export const buildScaleFilter = (probe: MediaProbe, targetHeight: number) => {
  const width = probe.width ?? 0;
  const height = probe.height ?? 0;
  const t = Math.round(targetHeight / 2) * 2;

  if (width >= height && height > t) {
    return `scale=-2:${t}`;
  }
  if (height > width && width > t) {
    return `scale=${t}:-2`;
  }
  return 'scale=trunc(iw/2)*2:trunc(ih/2)*2';
};

interface FfmpegArgsInput {
  input: string;
  output: string;
  plan: ProcessingPlan;
  probe: MediaProbe;
  targetHeight: number;
  encoder: VideoEncoder;
  preset: VideoTranscodePreset;
  title?: string;
}

export const buildFfmpegArgs = ({
  input,
  output,
  plan,
  probe,
  targetHeight,
  encoder,
  preset,
  title,
}: FfmpegArgsInput): string[] => {
  const settings = encoderSettings(encoder, preset);
  const args = [
    '-hide_banner',
    '-nostdin',
    '-y',
    '-nostats',
    '-progress',
    'pipe:1',
    '-i',
    input,
    '-map',
    '0:v:0',
    '-map',
    '0:a:0?',
  ];

  if (plan.video === 'copy') {
    args.push('-c:v', 'copy');
  } else {
    const maxKbps = plan.budgetKbps ?? settings.maxKbps;
    args.push('-vf', buildScaleFilter(probe, targetHeight));

    if (encoder === 'av1') {
      args.push(
        '-c:v',
        'libsvtav1',
        '-preset',
        '10',
        '-crf',
        String(settings.quality),
        '-svtav1-params',
        `mbr=${maxKbps}`,
        '-pix_fmt',
        'yuv420p'
      );
    } else {
      args.push(
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-profile:v',
        'high',
        '-pix_fmt',
        'yuv420p',
        '-crf',
        String(settings.quality),
        '-maxrate',
        `${maxKbps}k`,
        '-bufsize',
        `${maxKbps * 2}k`
      );
    }
  }

  if (plan.audio === 'copy') {
    args.push('-c:a', 'copy');
  } else if (plan.audio === 'encode') {
    args.push(
      '-c:a',
      encoder === 'av1' ? 'libopus' : 'aac',
      '-b:a',
      `${settings.audioKbps}k`,
      '-ac',
      '2'
    );
  }

  if (title) {
    args.push('-metadata', `title=${title}`);
  }

  args.push('-movflags', '+faststart', output);
  return args;
};
