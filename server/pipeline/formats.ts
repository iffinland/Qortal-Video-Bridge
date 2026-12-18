import type {
  VideoEncoder,
  VideoTranscodePreset,
} from '../../src/types/video.js';

/** Target size of the shorter side of the frame for each preset. */
export const PRESET_TARGET_HEIGHT: Record<VideoTranscodePreset, number> = {
  small: 540,
  balanced: 720,
  'high-quality': 1080,
};

/**
 * yt-dlp arguments that ask for a source already close to what we publish:
 * no larger than the target and, when the site offers it, in the codecs we
 * keep. A matching source is published without re-encoding.
 *
 * `res` in yt-dlp's sort is the smaller frame side, so portrait videos are
 * handled too. The `-f` chain falls back to any format when nothing fits.
 * `<=?` lets through formats without a known height (Odysee, BitChute).
 */
export const buildFormatArgs = (
  targetHeight: number,
  encoder: VideoEncoder
): string[] => {
  const vcodec = encoder === 'av1' ? 'av01' : 'h264';
  const acodec = encoder === 'av1' ? 'opus' : 'aac';
  const h = Math.round(targetHeight);

  return [
    '-S',
    `res:${h},vcodec:${vcodec},acodec:${acodec}`,
    '-f',
    `bv*[height<=?${h}]+ba/b[height<=?${h}]/bv*+ba/b`,
  ];
};
