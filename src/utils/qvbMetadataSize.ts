import type { VideoMetadata } from '../types/video';

/**
 * Qortal accepts a JSON resource of at most 25 KiB. Stay a little below it so
 * the JSON encoding of non-ASCII text never tips it over.
 */
export const QVB_METADATA_MAX_BYTES = 24 * 1024;

/** Cover sizes tried, largest first, when the full cover is too big. */
export const SMALL_COVER_ATTEMPTS = [
  { maxWidth: 480, quality: 0.7 },
  { maxWidth: 320, quality: 0.6 },
  { maxWidth: 240, quality: 0.5 },
];

export type ShrinkImage = (
  dataUrl: string,
  maxWidth: number,
  quality: number
) => Promise<string | null>;

export const metadataBytes = (metadata: VideoMetadata) =>
  new TextEncoder().encode(JSON.stringify(metadata)).length;

const fits = (metadata: VideoMetadata) =>
  metadataBytes(metadata) <= QVB_METADATA_MAX_BYTES;

/**
 * Make QVB's own metadata small enough for a Qortal JSON resource. The full
 * cover stays in the Q-Tube document and the video; here it is made smaller,
 * then replaced by the source site's address, and last the long texts are cut.
 */
export const fitQvbMetadata = async (
  metadata: VideoMetadata,
  shrinkImage: ShrinkImage
): Promise<VideoMetadata> => {
  if (fits(metadata)) return metadata;

  let next: VideoMetadata = { ...metadata };
  const cover = metadata.thumbnailUrl;

  if (cover?.startsWith('data:')) {
    for (const attempt of SMALL_COVER_ATTEMPTS) {
      const small = await shrinkImage(
        cover,
        attempt.maxWidth,
        attempt.quality
      ).catch(() => null);
      if (!small) break;
      const candidate = { ...next, thumbnailUrl: small };
      if (fits(candidate)) return candidate;
    }
    next = { ...next, thumbnailUrl: metadata.sourceThumbnailUrl };
    if (fits(next)) return next;
  }

  if (next.descriptionHtml) {
    next = { ...next, descriptionHtml: undefined };
    if (fits(next)) return next;
  }

  if (next.chapters?.length) {
    next = { ...next, chapters: undefined };
    if (fits(next)) return next;
  }

  if (next.tags && next.tags.length > 20) {
    next = { ...next, tags: next.tags.slice(0, 20) };
    if (fits(next)) return next;
  }

  // Cut the description until it fits.
  let description = next.description;
  while (description.length > 0 && !fits({ ...next, description })) {
    const over =
      metadataBytes({ ...next, description }) - QVB_METADATA_MAX_BYTES;
    const cut = Math.max(over + 16, 64);
    description = `${description.slice(0, Math.max(0, description.length - cut - 1)).trimEnd()}…`;
    if (description === '…') description = '';
  }
  return { ...next, description };
};

/** Draw a data-URL image smaller on a canvas and return it as JPEG. */
export const shrinkImageInBrowser: ShrinkImage = (dataUrl, maxWidth, quality) =>
  new Promise((resolve) => {
    const image = new Image();
    image.onload = () => {
      const scale = Math.min(1, maxWidth / (image.naturalWidth || maxWidth));
      const width = Math.max(1, Math.round(image.naturalWidth * scale));
      const height = Math.max(1, Math.round(image.naturalHeight * scale));
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext('2d');
      if (!context) {
        resolve(null);
        return;
      }
      context.drawImage(image, 0, 0, width, height);
      resolve(canvas.toDataURL('image/jpeg', quality));
    };
    image.onerror = () => resolve(null);
    image.src = dataUrl;
  });
