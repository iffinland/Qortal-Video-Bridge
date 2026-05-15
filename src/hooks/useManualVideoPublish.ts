import { objectToBase64, useAuth } from 'qapp-core';
import { useMemo, useState } from 'react';
import type { VideoMetadata } from '../types/video';
import { buildIdentifier } from '../types/video';
import { parseVideoResourceLink } from '../utils/videoResourceLinks';

export type ManualVideoSourceType = 'upload' | 'qtube' | 'bridge';

export interface ManualVideoForm {
  description: string;
  newPlaylist: string;
  performer: string;
  playlist: string;
  publishedDate: string;
  sourceType: ManualVideoSourceType;
  sourceUrl: string;
  thumbnailFile: File | null;
  thumbnailUrl: string;
  title: string;
  videoFile: File | null;
}

const normalizeText = (value: string) => value.replace(/\s+/g, ' ').trim();

const toPlainText = (value: string) =>
  value
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const buildThumbnailPath = (name: string, identifier: string) =>
  `/arbitrary/THUMBNAIL/${encodeURIComponent(name)}/${encodeURIComponent(identifier)}`;

export const useManualVideoPublish = () => {
  const { address, publicKey, primaryName } = useAuth();
  const [isPublishingManualVideo, setIsPublishingManualVideo] = useState(false);

  const canPublishManualVideo = useMemo(
    () => Boolean(address && publicKey && primaryName),
    [address, primaryName, publicKey]
  );

  const publishManualVideo = async (
    form: ManualVideoForm
  ): Promise<VideoMetadata> => {
    if (!address || !publicKey || !primaryName) {
      throw new Error(
        'A Qortal name, address, and public key are required before publishing.'
      );
    }

    const title = normalizeText(form.title);

    if (!title) {
      throw new Error('Title is required.');
    }

    setIsPublishingManualVideo(true);

    try {
      const identifier = buildIdentifier(
        form.sourceType === 'upload'
          ? form.videoFile?.name || title
          : form.sourceUrl,
        title
      );
      const now = new Date().toISOString();
      const sourceUrl = form.sourceType === 'upload' ? '' : form.sourceUrl.trim();
      const linkedResource =
        form.sourceType !== 'upload'
          ? parseVideoResourceLink(sourceUrl)
          : null;

      if (form.sourceType === 'upload' && !form.videoFile) {
        throw new Error('Choose a video file before publishing.');
      }

      if (form.sourceType !== 'upload' && !linkedResource) {
        throw new Error(
          'Paste a valid qortal://VIDEO, /arbitrary/VIDEO, or Q-Tube video link.'
        );
      }

      const descriptionHtml = form.description.trim();
      const descriptionText = toPlainText(descriptionHtml) || descriptionHtml;
      const thumbnailIdentifier = `${identifier}-thumbnail`;
      const qdnThumbnail = form.thumbnailFile
        ? {
            service: 'THUMBNAIL' as const,
            name: primaryName,
            identifier: thumbnailIdentifier,
          }
        : undefined;
      const thumbnailUrl =
        form.thumbnailUrl.trim() ||
        (qdnThumbnail
          ? buildThumbnailPath(qdnThumbnail.name, qdnThumbnail.identifier)
          : undefined);
      const playlist = normalizeText(form.newPlaylist) || normalizeText(form.playlist);

      const videoMetadata: VideoMetadata = {
        videoId: identifier,
        sourceUrl,
        title,
        description: descriptionText,
        descriptionHtml,
        duration: null,
        identifier,
        thumbnailUrl,
        qdnThumbnail,
        performer: normalizeText(form.performer) || undefined,
        playlist: playlist || undefined,
        publishedDate: form.publishedDate || undefined,
        sourceType: form.sourceType,
        publisher: {
          name: primaryName,
          address,
          publicKey,
        },
        qdn: linkedResource || {
          service: 'VIDEO',
          name: primaryName,
          identifier,
        },
        createdAt: now,
        localFilename:
          form.sourceType === 'upload'
            ? form.videoFile?.name || `${identifier}.mp4`
            : undefined,
      };
      const metadataBase64 = await objectToBase64(videoMetadata);
      const metadataTitle = `${title} metadata`;
      const metadataDescription =
        descriptionText || `Manual video entry for ${sourceUrl || title}`;
      const thumbnailResource = form.thumbnailFile
        ? {
            service: 'THUMBNAIL' as const,
            identifier: thumbnailIdentifier,
            name: primaryName,
            title: `${title} thumbnail`,
            description: `Thumbnail for ${title}`,
            filename: form.thumbnailFile.name,
            file: form.thumbnailFile,
          }
        : null;

      if (form.sourceType === 'upload' && form.videoFile) {
        const videoFile = form.videoFile;
        await qortalRequest({
          action: 'PUBLISH_MULTIPLE_QDN_RESOURCES',
          resources: [
            ...(thumbnailResource ? [thumbnailResource] : []),
            {
              service: 'VIDEO' as const,
              identifier,
              name: primaryName,
              title,
              description: descriptionText,
              filename: videoFile.name,
              file: videoFile,
            },
            {
              service: 'JSON' as const,
              identifier,
              name: primaryName,
              title: metadataTitle,
              description: metadataDescription,
              filename: 'metadata.json',
              data64: metadataBase64,
            },
          ],
        });

        return videoMetadata;
      }

      if (thumbnailResource) {
        await qortalRequest({
          action: 'PUBLISH_MULTIPLE_QDN_RESOURCES',
          resources: [
            thumbnailResource,
            {
              service: 'JSON' as const,
              identifier,
              name: primaryName,
              title: metadataTitle,
              description: metadataDescription,
              filename: 'metadata.json',
              data64: metadataBase64,
            },
          ],
        });

        return videoMetadata;
      }

      await qortalRequest({
        action: 'PUBLISH_QDN_RESOURCE',
        service: 'JSON',
        identifier,
        name: primaryName,
        title: metadataTitle,
        description: metadataDescription,
        filename: 'metadata.json',
        data64: metadataBase64,
      });

      return videoMetadata;
    } finally {
      setIsPublishingManualVideo(false);
    }
  };

  return {
    canPublishManualVideo,
    isPublishingManualVideo,
    publishManualVideo,
  };
};
