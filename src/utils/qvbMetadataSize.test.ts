import { describe, expect, it } from 'vitest';
import type { VideoMetadata } from '../types/video';
import {
  fitQvbMetadata,
  metadataBytes,
  QVB_METADATA_MAX_BYTES,
} from './qvbMetadataSize';

const base = (overrides: Partial<VideoMetadata> = {}): VideoMetadata =>
  ({
    videoId: 'abc',
    sourceUrl: 'https://rumble.com/v1',
    title: 'Title',
    description: 'Short description',
    duration: 60,
    identifier: 'qvb_rumble_abc',
    publisher: { name: 'Name', address: 'Qaddr', publicKey: 'key' },
    qdn: { service: 'VIDEO', name: 'Name', identifier: 'qvb_rumble_abc' },
    createdAt: '2026-12-18T00:00:00.000Z',
    ...overrides,
  }) as VideoMetadata;

const bigCover = `data:image/jpeg;base64,${'A'.repeat(90_000)}`;
const smallCover = `data:image/jpeg;base64,${'B'.repeat(8_000)}`;

describe('fitQvbMetadata', () => {
  it('keeps metadata that already fits', async () => {
    const metadata = base({ thumbnailUrl: smallCover });
    expect(await fitQvbMetadata(metadata, async () => null)).toBe(metadata);
  });

  it('uses a smaller cover when the full one is too big', async () => {
    const fitted = await fitQvbMetadata(
      base({ thumbnailUrl: bigCover }),
      async () => smallCover
    );
    expect(fitted.thumbnailUrl).toBe(smallCover);
    expect(metadataBytes(fitted)).toBeLessThanOrEqual(QVB_METADATA_MAX_BYTES);
  });

  it('falls back to the source address when shrinking fails', async () => {
    const fitted = await fitQvbMetadata(
      base({
        thumbnailUrl: bigCover,
        sourceThumbnailUrl: 'https://example.com/cover.jpg',
      }),
      async () => null
    );
    expect(fitted.thumbnailUrl).toBe('https://example.com/cover.jpg');
  });

  it('cuts a very long description last', async () => {
    const fitted = await fitQvbMetadata(
      base({ description: 'word '.repeat(10_000) }),
      async () => null
    );
    expect(metadataBytes(fitted)).toBeLessThanOrEqual(QVB_METADATA_MAX_BYTES);
    expect(fitted.description.endsWith('…')).toBe(true);
    expect(fitted.description.length).toBeGreaterThan(10_000);
  });
});
