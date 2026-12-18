import { useEffect, useMemo, useState } from 'react';
import type {
  QtubeCategoryChoice,
  VideoMetadata,
  VideoEncoder,
  VideoEncoderOption,
  VideoTranscodePreset,
  VideoTranscodePresetOption,
} from '../types/video';
import {
  MAX_IMPORT_QUEUE_ITEMS,
  type ImportQueueCandidate,
} from './useImportQueue';
import { checkSourceUrl, sourceFingerprint } from '../types/sources';

interface UseUploaderFormParams {
  currentQueueUrls: string[];
  defaultPreset?: VideoTranscodePreset;
  enqueueItems: (items: ImportQueueCandidate[]) => number;
  knownVideos: VideoMetadata[];
  presetOptions: VideoTranscodePresetOption[];
  encoderOptions: VideoEncoderOption[];
}

export const useUploaderForm = ({
  currentQueueUrls,
  defaultPreset,
  enqueueItems,
  knownVideos,
  presetOptions,
  encoderOptions,
}: UseUploaderFormParams) => {
  const [url, setUrl] = useState('');
  const [encoder, setEncoder] = useState<VideoEncoder>('h264');
  const [transcodePreset, setTranscodePreset] =
    useState<VideoTranscodePreset>('balanced');
  const [qtube, setQtube] = useState(false);
  const [qtubeCategory, setQtubeCategory] =
    useState<QtubeCategoryChoice>('auto');
  const [duplicateWarning, setDuplicateWarning] = useState<string | null>(null);

  const presetSummary =
    useMemo(
      () =>
        presetOptions.find((option) => option.key === transcodePreset) ||
        presetOptions[1],
      [presetOptions, transcodePreset]
    ) || presetOptions[0];
  const encoderSummary =
    useMemo(
      () =>
        encoderOptions.find((option) => option.key === encoder) ||
        encoderOptions[0],
      [encoder, encoderOptions]
    ) || encoderOptions[0];

  useEffect(() => {
    if (defaultPreset) {
      setTranscodePreset(defaultPreset);
    }
  }, [defaultPreset]);

  const handleProcessVideo = () => {
    const parsedUrls = Array.from(
      new Set(
        url
          .split(/[\s,]+/)
          .map((value) => value.trim())
          .filter(Boolean)
      )
    );

    if (!parsedUrls.length) {
      setDuplicateWarning('Add at least one video link before queueing.');
      return;
    }

    const queueFingerprints = new Set(
      currentQueueUrls.map((queueUrl) => sourceFingerprint(queueUrl))
    );
    const candidates: ImportQueueCandidate[] = [];
    const skipped: string[] = [];

    parsedUrls.forEach((parsedUrl) => {
      const check = checkSourceUrl(parsedUrl);
      if (!check.ok) {
        skipped.push(`Not added (${check.reason}): ${parsedUrl}`);
        return;
      }

      const nextFingerprint = sourceFingerprint(parsedUrl);
      const duplicate = knownVideos.find(
        (video) =>
          video.sourceUrl.trim() === parsedUrl ||
          sourceFingerprint(video.sourceUrl) === nextFingerprint
      );

      if (duplicate) {
        skipped.push(`Already imported: ${duplicate.title}`);
        return;
      }

      if (queueFingerprints.has(nextFingerprint)) {
        skipped.push(`Already in queue: ${parsedUrl}`);
        return;
      }

      queueFingerprints.add(nextFingerprint);
      candidates.push({
        url: parsedUrl,
        encoder,
        transcodePreset,
        qtube,
        qtubeCategory,
      });
    });

    const addedCount = enqueueItems(candidates);
    const queueFull =
      candidates.length > addedCount
        ? `Queue limit is ${MAX_IMPORT_QUEUE_ITEMS}; extra links were not added.`
        : null;

    if (addedCount > 0) {
      setUrl('');
    }

    if (skipped.length || queueFull) {
      setDuplicateWarning(
        [...skipped.slice(0, 3), queueFull].filter(Boolean).join(' ')
      );
      return;
    }

    setDuplicateWarning(null);
  };

  return {
    duplicateWarning,
    handleProcessVideo,
    presetSummary,
    setEncoder,
    setTranscodePreset,
    setUrl,
    encoder,
    encoderSummary,
    qtube,
    qtubeCategory,
    setQtube,
    setQtubeCategory,
    transcodePreset,
    url,
  };
};
