import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  DownloadVideoResponse,
  PublishJobState,
  VideoMetadata,
  VideoSourceQualityMode,
  VideoTranscodePreset,
} from '../types/video';

export const MAX_IMPORT_QUEUE_ITEMS = 20;

export type ImportQueueStatus =
  | 'queued'
  | 'processing'
  | 'waiting-for-approval'
  | 'publishing'
  | 'completed'
  | 'failed'
  | 'skipped-duplicate';

export interface ImportQueueItem {
  id: string;
  url: string;
  status: ImportQueueStatus;
  message: string | null;
  error: string | null;
  sourceQualityMode: VideoSourceQualityMode;
  transcodePreset: VideoTranscodePreset;
  videoTitle?: string;
}

export interface ImportQueueCandidate {
  url: string;
  sourceQualityMode: VideoSourceQualityMode;
  transcodePreset: VideoTranscodePreset;
}

interface UseImportQueueParams {
  job: PublishJobState;
  onVideoPublished: (video: VideoMetadata) => void;
  publishVideo: (
    url: string,
    transcodePreset?: VideoTranscodePreset,
    sourceQualityMode?: VideoSourceQualityMode
  ) => Promise<
    (DownloadVideoResponse & { videoMetadata: VideoMetadata }) | null
  >;
}

const createQueueId = () => {
  if (crypto.randomUUID) {
    return crypto.randomUUID();
  }

  return `queue-${Date.now()}-${Math.random().toString(36).slice(2)}`;
};

const mapJobPhaseToQueueStatus = (
  phase: PublishJobState['phase']
): ImportQueueStatus | null => {
  if (phase === 'downloading' || phase === 'preparing-upload') {
    return 'processing';
  }

  if (phase === 'waiting-for-approval') {
    return 'waiting-for-approval';
  }

  if (phase === 'publishing-metadata') {
    return 'publishing';
  }

  if (phase === 'error') {
    return 'failed';
  }

  if (phase === 'success') {
    return 'completed';
  }

  return null;
};

export const useImportQueue = ({
  job,
  onVideoPublished,
  publishVideo,
}: UseImportQueueParams) => {
  const [items, setItems] = useState<ImportQueueItem[]>([]);
  const [isPaused, setIsPaused] = useState(false);
  const activeItemIdRef = useRef<string | null>(null);
  const isProcessingRef = useRef(false);
  const itemsRef = useRef(items);
  const jobRef = useRef(job);

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  useEffect(() => {
    jobRef.current = job;
  }, [job]);

  const enqueueItems = useCallback((candidates: ImportQueueCandidate[]) => {
    if (!candidates.length) {
      return 0;
    }

    let addedCount = 0;

    setItems((current) => {
      const remainingSlots = Math.max(
        0,
        MAX_IMPORT_QUEUE_ITEMS - current.length
      );
      const nextCandidates = candidates.slice(0, remainingSlots);
      addedCount = nextCandidates.length;

      return [
        ...current,
        ...nextCandidates.map((candidate) => ({
          id: createQueueId(),
          url: candidate.url,
          status: 'queued' as const,
          message: 'Queued for import.',
          error: null,
          sourceQualityMode: candidate.sourceQualityMode,
          transcodePreset: candidate.transcodePreset,
        })),
      ];
    });

    return addedCount;
  }, []);

  const removeItem = useCallback((id: string) => {
    if (activeItemIdRef.current === id) {
      return;
    }

    setItems((current) => current.filter((item) => item.id !== id));
  }, []);

  const retryItem = useCallback((id: string) => {
    setItems((current) =>
      current.map((item) =>
        item.id === id && item.status === 'failed'
          ? {
              ...item,
              status: 'queued',
              message: 'Queued for retry.',
              error: null,
            }
          : item
      )
    );
  }, []);

  const clearCompleted = useCallback(() => {
    setItems((current) =>
      current.filter(
        (item) =>
          item.status !== 'completed' && item.status !== 'skipped-duplicate'
      )
    );
  }, []);

  const processNext = useCallback(async () => {
    if (isPaused || isProcessingRef.current) {
      return;
    }

    const nextItem = itemsRef.current.find((item) => item.status === 'queued');

    if (!nextItem) {
      return;
    }

    isProcessingRef.current = true;
    activeItemIdRef.current = nextItem.id;
    setItems((current) =>
      current.map((item) =>
        item.id === nextItem.id
          ? {
              ...item,
              status: 'processing',
              message: 'Preparing import.',
              error: null,
            }
          : item
      )
    );

    const result = await publishVideo(
      nextItem.url,
      nextItem.transcodePreset,
      nextItem.sourceQualityMode
    );
    const latestJob = jobRef.current;

    if (result?.success) {
      onVideoPublished(result.videoMetadata);
      setItems((current) =>
        current.map((item) =>
          item.id === nextItem.id
            ? {
                ...item,
                status: 'completed',
                message: 'Imported to QDN.',
                error: null,
                videoTitle: result.videoMetadata.title,
              }
            : item
        )
      );
    } else {
      setItems((current) =>
        current.map((item) =>
          item.id === nextItem.id
            ? {
                ...item,
                status: 'failed',
                message: null,
                error: latestJob.error || 'Import failed.',
              }
            : item
        )
      );
    }

    activeItemIdRef.current = null;
    isProcessingRef.current = false;
  }, [isPaused, onVideoPublished, publishVideo]);

  useEffect(() => {
    void processNext();
  }, [items, processNext]);

  useEffect(() => {
    const activeItemId = activeItemIdRef.current;
    const nextStatus = mapJobPhaseToQueueStatus(job.phase);

    if (!activeItemId || !nextStatus) {
      return;
    }

    setItems((current) =>
      current.map((item) =>
        item.id === activeItemId
          ? {
              ...item,
              status: nextStatus,
              message: job.message,
              error: job.error,
            }
          : item
      )
    );
  }, [job.error, job.message, job.phase]);

  const queuedCount = items.filter((item) => item.status === 'queued').length;
  const activeItem =
    items.find((item) => item.id === activeItemIdRef.current) || null;

  return {
    activeItem,
    clearCompleted,
    enqueueItems,
    isPaused,
    items,
    queuedCount,
    removeItem,
    retryItem,
    setIsPaused,
  };
};
