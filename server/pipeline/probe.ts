export interface MediaProbe {
  durationSeconds: number;
  sizeBytes: number;
  videoCodec?: string;
  audioCodec?: string;
  width?: number;
  height?: number;
  pixFmt?: string;
}

interface FfprobeStream {
  codec_type?: string;
  codec_name?: string;
  width?: number;
  height?: number;
  pix_fmt?: string;
  disposition?: { attached_pic?: number };
}

interface FfprobeOutput {
  streams?: FfprobeStream[];
  format?: { duration?: string; size?: string };
}

/** Arguments for `ffprobe` that print what parseFfprobeJson reads. */
export const ffprobeArgs = (file: string) => [
  '-v',
  'error',
  '-print_format',
  'json',
  '-show_format',
  '-show_streams',
  file,
];

export const parseFfprobeJson = (raw: string): MediaProbe => {
  const data = JSON.parse(raw) as FfprobeOutput;
  const streams = data.streams ?? [];
  // Cover art is stored as a video stream; it is not the video.
  const video = streams.find(
    (stream) =>
      stream.codec_type === 'video' && !stream.disposition?.attached_pic
  );
  const audio = streams.find((stream) => stream.codec_type === 'audio');
  const duration = Number(data.format?.duration);
  const size = Number(data.format?.size);

  return {
    durationSeconds: Number.isFinite(duration) ? duration : 0,
    sizeBytes: Number.isFinite(size) ? size : 0,
    videoCodec: video?.codec_name?.toLowerCase(),
    audioCodec: audio?.codec_name?.toLowerCase(),
    width: video?.width,
    height: video?.height,
    pixFmt: video?.pix_fmt?.toLowerCase(),
  };
};
