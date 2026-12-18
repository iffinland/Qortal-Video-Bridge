import { describe, expect, it } from 'vitest';
import type { DetectedSource } from '../../src/types/sources.js';
import { mapSourceInfo } from './metadata.js';
import { frameSeekSeconds, thumbnailArgs } from './thumbnail.js';

const source: DetectedSource = {
  platform: 'peertube',
  sourceId: 'framatube.org-4Tg9KUhgBQSYB383W7VUKV',
  url: 'https://framatube.org/w/4Tg9KUhgBQSYB383W7VUKV',
};

describe('mapSourceInfo', () => {
  it('keeps the source details', () => {
    const fields = mapSourceInfo(
      {
        id: '4Tg9KUhgBQSYB383W7VUKV',
        title: '  Bruce Schneier introduces FSF EncryptFest ',
        description: 'Talk.',
        duration: 119.4,
        channel: 'Free Software Foundation channel',
        channel_url: 'https://framatube.org/video-channels/fsf_channel',
        uploader: 'Free Software Foundation',
        upload_date: '20261028',
        timestamp: 1793215739,
        tags: ['privacy', 'Privacy', ' encryption ', '', 42],
        categories: ['Activism'],
        chapters: [
          { start_time: 0, end_time: 30, title: 'Intro' },
          { start_time: 30.6, title: 'Talk' },
          { start_time: 'x', title: 'Broken' },
        ],
        license: 'Attribution',
        language: 'en',
        thumbnail: 'https://framatube.org/lazy-static/thumbnails/a.jpg',
      },
      source,
      'fallback'
    );

    expect(fields).toEqual({
      title: 'Bruce Schneier introduces FSF EncryptFest',
      description: 'Talk.',
      duration: 119,
      channelName: 'Free Software Foundation channel',
      channelUrl: 'https://framatube.org/video-channels/fsf_channel',
      originalPublishDate: '20261028',
      originalPublishedAt: '2026-10-28T19:28:59.000Z',
      sourcePlatform: 'peertube',
      sourceId: '4Tg9KUhgBQSYB383W7VUKV',
      sourceThumbnailUrl: 'https://framatube.org/lazy-static/thumbnails/a.jpg',
      tags: ['privacy', 'encryption'],
      categories: ['Activism'],
      chapters: [
        { startTime: 0, title: 'Intro' },
        { startTime: 31, title: 'Talk' },
      ],
      license: 'Attribution',
      language: 'en',
    });
  });

  it('copes with sparse info', () => {
    const fields = mapSourceInfo({ timestamp: 1720561767 }, source, 'fallback');
    expect(fields.title).toBe('fallback');
    expect(fields.description).toBe('');
    expect(fields.duration).toBeNull();
    expect(fields.originalPublishDate).toBe('20240709');
    expect(fields.tags).toBeUndefined();
    expect(fields.sourceId).toBe(source.sourceId);
  });

  it('caps very long descriptions and tag lists', () => {
    const fields = mapSourceInfo(
      {
        description: 'x'.repeat(50_000),
        tags: Array.from({ length: 80 }, (_, i) => `tag${i}`),
      },
      source,
      'fallback'
    );
    expect(fields.description.length).toBe(20_000);
    expect(fields.tags).toHaveLength(30);
  });
});

describe('mapSourceInfo on Odysee', () => {
  it('drops internal c: tags', () => {
    const fields = mapSourceInfo(
      { tags: ['c:scheduled:show', 'news'] },
      { platform: 'odysee', sourceId: 'abc', url: 'https://odysee.com/a:abc' },
      'fallback'
    );
    expect(fields.tags).toEqual(['news']);
  });
});

describe('thumbnail helpers', () => {
  it('seeks into the video but not past its middle', () => {
    expect(frameSeekSeconds(0)).toBe(0);
    expect(frameSeekSeconds(1.5)).toBe(0.75);
    expect(frameSeekSeconds(150)).toBe(15);
    expect(frameSeekSeconds(7200)).toBe(60);
  });

  it('builds a one-frame JPEG command', () => {
    const args = thumbnailArgs(
      'in.mp4',
      'out.jpg',
      { width: 640, quality: 4 },
      15
    );
    expect(args.join(' ')).toContain('-ss 15 -i in.mp4 -frames:v 1');
    expect(args.at(-1)).toBe('out.jpg');
  });
});
