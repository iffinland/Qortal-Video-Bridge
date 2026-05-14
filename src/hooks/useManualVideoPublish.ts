import { objectToBase64, useAuth } from 'qapp-core';
import { useMemo, useState } from 'react';
import type { VideoMetadata } from '../types/video';
import { buildIdentifier } from '../types/video';
import { parseVideoResourceLink } from '../utils/videoResourceLinks';

export type ManualVideoSourceType = 'upload' | 'qdn-link';

export interface ManualVideoForm {
  description: string;
  sourceType: ManualVideoSourceType;
  sourceUrl: string;
  thumbnailUrl: string;
  title: string;
  videoFile: File | null;
}

const normalizeText = (value: string) => value.replace(/\s+/g, ' ').trim();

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
    const description = form.description.trim();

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
        form.sourceType === 'qdn-link'
          ? parseVideoResourceLink(sourceUrl)
          : null;

      if (form.sourceType === 'upload' && !form.videoFile) {
        throw new Error('Choose a video file before publishing.');
      }

      if (form.sourceType === 'qdn-link' && !linkedResource) {
        throw new Error(
          'Paste a valid qortal://VIDEO, /arbitrary/VIDEO, or Q-Tube video link.'
        );
      }

      const videoMetadata: VideoMetadata = {
        videoId: identifier,
        sourceUrl,
        title,
        description,
        duration: null,
        identifier,
        thumbnailUrl: form.thumbnailUrl.trim() || undefined,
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
        description || `Manual video entry for ${sourceUrl || title}`;

      if (form.sourceType === 'upload' && form.videoFile) {
        await qortalRequest({
          action: 'PUBLISH_MULTIPLE_QDN_RESOURCES',
          resources: [
            {
              service: 'VIDEO',
              identifier,
              name: primaryName,
              title,
              description,
              filename: form.videoFile.name,
              file: form.videoFile,
            },
            {
              service: 'JSON',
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
