import { describe, expect, it } from 'vitest';
import type { VideoMetadata } from '../types/video.js';
import {
  buildQtubeDescriptions,
  buildQtubeIdentifier,
  buildQtubePublishPlan,
  guessQtubeCategory,
  QTUBE_DEFAULT_CATEGORY,
} from './qtube.js';

const video = (overrides: Partial<VideoMetadata> = {}): VideoMetadata => ({
  videoId: 'SkVqJ1SGeL0',
  sourceUrl: 'https://www.youtube.com/watch?v=SkVqJ1SGeL0',
  title: 'How Qortal Works: A Very Long Title That Goes On & On',
  description:
    'First line.\nSee https://example.org/page.\n\nSecond <b>part</b>.',
  duration: 151,
  identifier: 'qvb-skvqj1sgel0',
  channelName: 'Some Channel',
  channelUrl: 'https://www.youtube.com/@some',
  originalPublishDate: '20261028',
  sourcePlatform: 'youtube',
  sourceId: 'SkVqJ1SGeL0',
  tags: ['qortal', 'web 3'],
  license: 'Creative Commons Attribution license (reuse allowed)',
  publisher: { name: 'Qortal-Video-Bridge', address: 'Q1', publicKey: 'pk' },
  qdn: { service: 'VIDEO', name: 'Qortal-Video-Bridge', identifier: 'x' },
  createdAt: '2026-12-18T00:00:00.000Z',
  ...overrides,
});

describe('guessQtubeCategory', () => {
  it('maps source categories', () => {
    expect(guessQtubeCategory(['News & Politics'])).toBe(9);
    expect(guessQtubeCategory(['unknown', 'Science & Technology'])).toBe(7);
  });

  it('falls back to Other', () => {
    expect(guessQtubeCategory(undefined)).toBe(QTUBE_DEFAULT_CATEGORY);
    expect(guessQtubeCategory(['Something else'])).toBe(99);
  });
});

describe('buildQtubeIdentifier', () => {
  it('follows the Q-Tube pattern', () => {
    expect(buildQtubeIdentifier('Hello World!', 'youtube', 'SkVqJ1SGeL0')).toBe(
      'qtube_vid_hello-world_skvqj1sgel0'
    );
    expect(buildQtubeIdentifier('Hi', 'rumble', 'v6abcd-XYZ')).toBe(
      'qtube_vid_hi_rbv6abcdxyz'
    );
  });

  it('stays within the QDN limit with _metadata', () => {
    const id = buildQtubeIdentifier(
      'x'.repeat(200),
      'peertube',
      'a1b2c3d4-e5f6-a7b8-c9d0-e1f2a3b4c5d6'
    );
    expect(`${id}_metadata`.length).toBeLessThanOrEqual(64);
  });

  it('uses a placeholder for titles without letters', () => {
    expect(buildQtubeIdentifier('!!!', 'web', 'abc')).toBe(
      'qtube_vid_video_wbabc'
    );
  });
});

describe('buildQtubeDescriptions', () => {
  it('adds a source footer and escapes HTML', () => {
    const { fullDescription, htmlDescription } =
      buildQtubeDescriptions(video());
    expect(fullDescription).toContain(
      'Source: https://www.youtube.com/watch?v=SkVqJ1SGeL0'
    );
    expect(fullDescription).toContain(
      'Original channel: Some Channel (https://www.youtube.com/@some)'
    );
    expect(fullDescription).toContain('First published on YouTube: 2026-10-28');
    expect(fullDescription).toContain('Tags: #qortal #web3');
    expect(fullDescription).toContain(
      'Published to QDN by Qortal-Video-Bridge'
    );
    expect(htmlDescription).toContain('&lt;b&gt;part&lt;/b&gt;');
    expect(htmlDescription).not.toContain('<b>');
    expect(htmlDescription).toContain(
      '<a href="https://example.org/page" target="_blank" rel="noopener noreferrer">'
    );
    expect(htmlDescription).toContain('First line.<br>See');
  });

  it('works without a description', () => {
    const { fullDescription } = buildQtubeDescriptions(
      video({ description: '' })
    );
    expect(fullDescription.startsWith('—\nSource:')).toBe(true);
  });
});

describe('buildQtubePublishPlan', () => {
  const plan = buildQtubePublishPlan({
    video: video(),
    category: 7,
    videoImage: 'data:image/jpeg;base64,AAA',
    extracts: ['data:image/jpeg;base64,BBB'],
    fileSize: 1234,
    code: 'ab12c',
  });

  it('links the document to the video', () => {
    expect(plan.metadataIdentifier).toBe(`${plan.videoIdentifier}_metadata`);
    expect(plan.document.videoReference).toEqual({
      name: 'Qortal-Video-Bridge',
      identifier: plan.videoIdentifier,
      service: 'VIDEO',
    });
    expect(plan.document.commentsId).toBe('qtube_vid__cm_skvqj1sgel0');
  });

  it('writes the Q-Tube QDN description and title', () => {
    expect(
      plan.qdnDescription.startsWith(
        '**category:7;subcategory:;code:ab12c**First line.'
      )
    ).toBe(true);
    expect(plan.qdnDescription.length).toBeLessThanOrEqual(
      '**category:7;subcategory:;code:ab12c**'.length + 150
    );
    expect(plan.qdnTitle.length).toBeLessThanOrEqual(50);
  });

  it('fills the document fields Q-Tube reads', () => {
    expect(plan.document).toMatchObject({
      version: 1,
      category: 7,
      subcategory: '',
      code: 'ab12c',
      videoType: 'video/mp4',
      filename: 'How_Qortal_Work.mp4',
      fileSize: 1234,
      duration: 151,
    });
  });

  it('makes a random code when none is given', () => {
    const other = buildQtubePublishPlan({
      video: video(),
      category: 99,
      videoImage: 'x',
      extracts: [],
      fileSize: 1,
    });
    expect(other.code).toMatch(/^[a-z0-9]{5}$/);
  });
});
