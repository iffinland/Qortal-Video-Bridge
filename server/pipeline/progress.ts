const YTDLP_PROGRESS_TAG = 'QVBDL';

/** yt-dlp arguments that print one machine-readable progress line per update. */
export const ytDlpProgressArgs = () => [
  '--newline',
  '--progress',
  '--progress-template',
  `download:${YTDLP_PROGRESS_TAG} %(progress.downloaded_bytes)s %(progress.total_bytes,progress.total_bytes_estimate)s`,
];

/** Fraction 0..1 from a yt-dlp progress line, or null for other lines. */
export const parseYtDlpProgress = (line: string): number | null => {
  const match = new RegExp(`^${YTDLP_PROGRESS_TAG} (\\S+) (\\S+)`).exec(
    line.trim()
  );
  if (!match) return null;

  const done = Number(match[1]);
  const total = Number(match[2]);
  if (!Number.isFinite(done) || !Number.isFinite(total) || total <= 0) {
    return null;
  }
  return Math.min(1, Math.max(0, done / total));
};

/** Fraction 0..1 from an ffmpeg `-progress` line, or null for other lines. */
export const parseFfmpegProgress = (
  line: string,
  durationSeconds: number
): number | null => {
  const trimmed = line.trim();
  if (trimmed === 'progress=end') return 1;
  if (!durationSeconds) return null;

  // out_time_ms is also in microseconds (an old ffmpeg naming quirk).
  const match = /^out_time_(?:us|ms)=(\d+)$/.exec(trimmed);
  if (!match) return null;

  return Math.min(1, Number(match[1]) / 1e6 / durationSeconds);
};
