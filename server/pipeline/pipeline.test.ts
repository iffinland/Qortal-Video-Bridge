import { describe, expect, it } from 'vitest';
import { buildFormatArgs } from './formats.js';
import {
  buildFfmpegArgs,
  buildScaleFilter,
  planProcessing,
  QDN_MAX_RESOURCE_BYTES,
} from './plan.js';
import type { MediaProbe } from './probe.js';
import { parseFfprobeJson } from './probe.js';
import { parseFfmpegProgress, parseYtDlpProgress } from './progress.js';

const MB = 1024 * 1024;

const h264Source: MediaProbe = {
  durationSeconds: 150,
  sizeBytes: 14 * MB,
  videoCodec: 'h264',
  audioCodec: 'aac',
  width: 1280,
  height: 720,
  pixFmt: 'yuv420p',
};

const plan = (probe: Partial<MediaProbe>, extra = {}) =>
  planProcessing({
    probe: { ...h264Source, ...probe },
    targetHeight: 720,
    encoder: 'h264',
    preset: 'balanced',
    ...extra,
  });

describe('buildFormatArgs', () => {
  it('asks for H.264/AAC no larger than the target', () => {
    expect(buildFormatArgs(720, 'h264')).toEqual([
      '-S',
      'res:720,vcodec:h264,acodec:aac',
      '-f',
      'bv*[height<=?720]+ba/b[height<=?720]/bv*+ba/b',
    ]);
  });

  it('asks for AV1/Opus when AV1 is chosen', () => {
    expect(buildFormatArgs(1080, 'av1')[1]).toBe(
      'res:1080,vcodec:av01,acodec:opus'
    );
  });
});

describe('planProcessing', () => {
  it('copies a source that already fits', () => {
    expect(plan({})).toMatchObject({
      mode: 'copy',
      video: 'copy',
      audio: 'copy',
    });
  });

  it('re-encodes only the audio when only the audio is wrong', () => {
    expect(plan({ audioCodec: 'opus' })).toMatchObject({
      mode: 'audio-only',
      video: 'copy',
      audio: 'encode',
    });
  });

  it('re-encodes the video for a foreign codec, keeping good audio', () => {
    expect(plan({ videoCodec: 'vp9' })).toMatchObject({
      mode: 'transcode',
      video: 'encode',
      audio: 'copy',
    });
  });

  it('re-encodes a frame above the target', () => {
    expect(plan({ width: 1920, height: 1080 }).video).toBe('encode');
  });

  it('judges portrait video by its shorter side', () => {
    expect(plan({ width: 720, height: 1280 }).mode).toBe('copy');
    expect(plan({ width: 1080, height: 1920 }).video).toBe('encode');
  });

  it('re-encodes a non-4:2:0 pixel format', () => {
    expect(plan({ pixFmt: 'yuv444p' }).video).toBe('encode');
  });

  it('marks a video without sound', () => {
    expect(plan({ audioCodec: undefined }).audio).toBe('none');
  });

  it('keeps an AV1/Opus source as is when AV1 is chosen', () => {
    expect(
      plan({ videoCodec: 'av1', audioCodec: 'opus' }, { encoder: 'av1' }).mode
    ).toBe('copy');
  });

  it('lowers the bitrate to fit the QDN limit', () => {
    const result = plan({
      durationSeconds: 14400,
      sizeBytes: QDN_MAX_RESOURCE_BYTES + 1,
    });
    expect(result.video).toBe('encode');
    expect(result.budgetKbps).toBeGreaterThan(150);
    expect(result.budgetKbps).toBeLessThan(1600);
  });

  it('refuses a video that cannot fit the limit', () => {
    expect(() =>
      plan({ durationSeconds: 200_000, sizeBytes: QDN_MAX_RESOURCE_BYTES + 1 })
    ).toThrow(/too long/);
  });

  it('refuses a file without video', () => {
    expect(() => plan({ videoCodec: undefined })).toThrow(/no video/);
  });
});

describe('buildScaleFilter', () => {
  it('scales landscape by height and portrait by width', () => {
    expect(
      buildScaleFilter({ ...h264Source, width: 1920, height: 1080 }, 720)
    ).toBe('scale=-2:720');
    expect(
      buildScaleFilter({ ...h264Source, width: 1080, height: 1920 }, 720)
    ).toBe('scale=720:-2');
  });

  it('never scales up', () => {
    expect(
      buildScaleFilter({ ...h264Source, width: 640, height: 360 }, 720)
    ).toBe('scale=trunc(iw/2)*2:trunc(ih/2)*2');
  });
});

describe('buildFfmpegArgs', () => {
  const base = {
    input: 'in.mp4',
    output: 'out.mp4',
    probe: h264Source,
    targetHeight: 720,
    preset: 'balanced' as const,
  };

  it('copies both streams with fast start for a fitting source', () => {
    const args = buildFfmpegArgs({
      ...base,
      encoder: 'h264',
      plan: plan({}),
    });
    expect(args).toContain('copy');
    expect(args).not.toContain('libx264');
    expect(args.join(' ')).toContain('-c:v copy');
    expect(args.join(' ')).toContain('-c:a copy');
    expect(args.join(' ')).toContain('-movflags +faststart');
    expect(args.at(-1)).toBe('out.mp4');
  });

  it('uses x264 veryfast with a bitrate ceiling', () => {
    const args = buildFfmpegArgs({
      ...base,
      encoder: 'h264',
      plan: plan({ videoCodec: 'vp9', width: 1920, height: 1080 }),
      probe: { ...h264Source, videoCodec: 'vp9', width: 1920, height: 1080 },
    }).join(' ');
    expect(args).toContain('-c:v libx264 -preset veryfast');
    expect(args).toContain('-maxrate 1600k');
    expect(args).toContain('-vf scale=-2:720');
  });

  it('uses the fit budget when the file must shrink', () => {
    const shrink = plan({ durationSeconds: 14400, sizeBytes: 3 * 1024 * MB });
    const args = buildFfmpegArgs({
      ...base,
      encoder: 'h264',
      plan: shrink,
    }).join(' ');
    expect(args).toContain(`-maxrate ${shrink.budgetKbps}k`);
  });

  it('uses SVT-AV1 and Opus for AV1', () => {
    const probe = { ...h264Source, audioCodec: 'mp3' };
    const args = buildFfmpegArgs({
      ...base,
      probe,
      encoder: 'av1',
      plan: planProcessing({
        probe,
        targetHeight: 720,
        encoder: 'av1',
        preset: 'balanced',
      }),
    }).join(' ');
    expect(args).toContain('-c:v libsvtav1');
    expect(args).toContain('-c:a libopus');
  });
});

describe('parseFfprobeJson', () => {
  it('reads the video, audio and format, skipping cover art', () => {
    const probe = parseFfprobeJson(
      JSON.stringify({
        streams: [
          {
            codec_type: 'video',
            codec_name: 'mjpeg',
            disposition: { attached_pic: 1 },
          },
          {
            codec_type: 'video',
            codec_name: 'H264',
            width: 1280,
            height: 720,
            pix_fmt: 'yuv420p',
            disposition: { attached_pic: 0 },
          },
          { codec_type: 'audio', codec_name: 'aac' },
        ],
        format: { duration: '150.08', size: '14053163' },
      })
    );
    expect(probe).toEqual({
      durationSeconds: 150.08,
      sizeBytes: 14053163,
      videoCodec: 'h264',
      audioCodec: 'aac',
      width: 1280,
      height: 720,
      pixFmt: 'yuv420p',
    });
  });
});

describe('progress parsers', () => {
  it('reads yt-dlp progress lines', () => {
    expect(parseYtDlpProgress('QVBDL 500 1000')).toBe(0.5);
    expect(parseYtDlpProgress('QVBDL 500 NA')).toBeNull();
    expect(parseYtDlpProgress('[download] 50%')).toBeNull();
  });

  it('reads ffmpeg progress lines', () => {
    expect(parseFfmpegProgress('out_time_us=75000000', 150)).toBe(0.5);
    expect(parseFfmpegProgress('out_time_ms=150000000', 150)).toBe(1);
    expect(parseFfmpegProgress('progress=end', 0)).toBe(1);
    expect(parseFfmpegProgress('fps=30', 150)).toBeNull();
  });
});
