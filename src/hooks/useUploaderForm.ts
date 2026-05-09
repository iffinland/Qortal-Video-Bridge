import { useEffect, useMemo, useState } from 'react';
import type {
  VideoMetadata,
  VideoSourceQualityMode,
  VideoSourceQualityModeOption,
  VideoTranscodePreset,
  VideoTranscodePresetOption,
} from '../types/video';
import {
  MAX_IMPORT_QUEUE_ITEMS,
  type ImportQueueCandidate,
} from './useImportQueue';

const extractVideoFingerprint = (value: string) => {
  try {
    const url = new URL(value.trim());

    if (url.hostname.includes('youtu.be')) {
      return url.pathname.slice(1);
    }

    return url.searchParams.get('v') || value.trim();
  } catch {
    return value.trim();
  }
};

interface UseUploaderFormParams {
  currentQueueUrls: string[];
  defaultPreset?: VideoTranscodePreset;
  enqueueItems: (items: ImportQueueCandidate[]) => number;
  knownVideos: VideoMetadata[];
  presetOptions: VideoTranscodePresetOption[];
  sourceQualityOptions: VideoSourceQualityModeOption[];
}

export const useUploaderForm = ({
  currentQueueUrls,
  defaultPreset,
  enqueueItems,
  knownVideos,
  presetOptions,
  sourceQualityOptions,
}: UseUploaderFormParams) => {
  const [url, setUrl] = useState('');
  const [sourceQualityMode, setSourceQualityMode] =
    useState<VideoSourceQualityMode>('compatibility');
  const [transcodePreset, setTranscodePreset] =
    useState<VideoTranscodePreset>('balanced');
  const [duplicateWarning, setDuplicateWarning] = useState<string | null>(null);

  const presetSummary =
    useMemo(
      () =>
        presetOptions.find((option) => option.key === transcodePreset) ||
        presetOptions[1],
      [presetOptions, transcodePreset]
    ) || presetOptions[0];
  const sourceQualitySummary =
    useMemo(
      () =>
        sourceQualityOptions.find(
          (option) => option.key === sourceQualityMode
        ) || sourceQualityOptions[0],
      [sourceQualityMode, sourceQualityOptions]
    ) || sourceQualityOptions[0];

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
      setDuplicateWarning('Add at least one YouTube URL before queueing.');
      return;
    }

    const queueFingerprints = new Set(
      currentQueueUrls.map((queueUrl) => extractVideoFingerprint(queueUrl))
    );
    const candidates: ImportQueueCandidate[] = [];
    const skipped: string[] = [];

    parsedUrls.forEach((parsedUrl) => {
      const nextFingerprint = extractVideoFingerprint(parsedUrl);
      const duplicate = knownVideos.find(
        (video) =>
          video.sourceUrl.trim() === parsedUrl ||
          extractVideoFingerprint(video.sourceUrl) === nextFingerprint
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
        sourceQualityMode,
        transcodePreset,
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
    setSourceQualityMode,
    setTranscodePreset,
    setUrl,
    sourceQualityMode,
    sourceQualitySummary,
    transcodePreset,
    url,
  };
};
