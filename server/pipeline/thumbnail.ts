/** Thumbnails are stored inside the metadata JSON, so they must stay small. */
export const THUMBNAIL_MAX_BYTES = 120 * 1024;

export interface ThumbnailAttempt {
  width: number;
  quality: number;
}

/** Tried in order until the JPEG is small enough. */
export const THUMBNAIL_ATTEMPTS: ThumbnailAttempt[] = [
  { width: 640, quality: 4 },
  { width: 640, quality: 8 },
  { width: 480, quality: 10 },
];

/**
 * ffmpeg arguments for a JPEG thumbnail, either from an image (the source
 * site's thumbnail) or from one frame of the video at `seekSeconds`.
 */
export const thumbnailArgs = (
  input: string,
  output: string,
  attempt: ThumbnailAttempt,
  seekSeconds?: number
) => [
  '-hide_banner',
  '-nostdin',
  '-y',
  '-loglevel',
  'error',
  ...(seekSeconds !== undefined ? ['-ss', String(seekSeconds)] : []),
  '-i',
  input,
  '-frames:v',
  '1',
  '-vf',
  `scale='min(${attempt.width},iw)':-2`,
  '-q:v',
  String(attempt.quality),
  output,
];

/** A frame a little into the video; the first frame is often black. */
export const frameSeekSeconds = (durationSeconds: number) =>
  durationSeconds > 0
    ? Math.min(Math.max(1, durationSeconds * 0.1), durationSeconds / 2, 60)
    : 0;
