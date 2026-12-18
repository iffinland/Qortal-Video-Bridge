import axios from 'axios';
import { objectToBase64, useAuth } from 'qapp-core';
import { useCallback, useMemo, useRef, useState } from 'react';
import { getHelperUrl } from '../config/helper';
import type {
  HelperCreateJobResponse,
  HelperHealthResponse,
  HelperJobStatus,
} from '../types/helper';
import type {
  DownloadVideoRequest,
  DownloadVideoResponse,
  PublishJobState,
  VideoMetadata,
  VideoEncoder,
  VideoTranscodePreset,
} from '../types/video';
import { buildIdentifier } from '../types/video';

const HELPER_URL = getHelperUrl();

const defaultJobState: PublishJobState = {
  phase: 'idle',
  message: null,
  error: null,
};

const helperHealthUrl = `${HELPER_URL}/health`;
const MAX_VIDEO_PUBLISH_TITLE_LENGTH = 140;
const MAX_VIDEO_PUBLISH_DESCRIPTION_LENGTH = 280;

const normalizePublishText = (value: string, maxLength: number) => {
  const normalized = value.replace(/\s+/g, ' ').trim();

  if (!normalized) {
    return '';
  }

  if (normalized.length <= maxLength) {
    return normalized;
  }

  return `${normalized.slice(0, maxLength - 1).trimEnd()}…`;
};

const toVideoPublishPayload = (videoMetadata: VideoMetadata) => {
  const safeTitle =
    normalizePublishText(videoMetadata.title, MAX_VIDEO_PUBLISH_TITLE_LENGTH) ||
    videoMetadata.identifier;
  const safeDescription =
    normalizePublishText(
      videoMetadata.description,
      MAX_VIDEO_PUBLISH_DESCRIPTION_LENGTH
    ) || `Imported from ${videoMetadata.sourceUrl}`;

  return {
    title: safeTitle,
    description: safeDescription,
  };
};

const normalizePublishError = (caughtError: unknown) => {
  if (axios.isAxiosError(caughtError)) {
    const status = caughtError.response?.status;
    const helperMessage = caughtError.response?.data?.message;

    if (status === 400) {
      return helperMessage || 'The video request was rejected by the helper.';
    }

    if (status === 401) {
      return 'Authentication is required before publishing.';
    }

    if (status === 429) {
      return (
        helperMessage || 'The helper is busy right now. Please retry shortly.'
      );
    }

    if (status === 503) {
      return helperMessage || 'The helper is temporarily unavailable.';
    }

    if (status === 502 || status === 504) {
      return (
        helperMessage ||
        'The local helper timed out while processing the video. Please retry in a moment.'
      );
    }

    if (caughtError.code === 'ECONNABORTED') {
      return 'The local helper took too long to respond. Large local transcodes may need a longer timeout.';
    }

    if (caughtError.message === 'Network Error') {
      return `Could not reach the local helper service at ${HELPER_URL}. Make sure the helper is running on this computer and that ${helperHealthUrl} responds.`;
    }

    return (
      helperMessage || caughtError.message || 'Failed to process the video.'
    );
  }

  if (typeof caughtError === 'object' && caughtError !== null) {
    const record = caughtError as Record<string, unknown>;
    const nestedError =
      typeof record.error === 'object' && record.error !== null
        ? (record.error as Record<string, unknown>)
        : null;
    const message =
      (typeof record.message === 'string' && record.message) ||
      (typeof nestedError?.message === 'string' && nestedError.message) ||
      (typeof nestedError?.reason === 'string' && nestedError.reason);

    if (message) {
      return message;
    }
  }

  return caughtError instanceof Error
    ? caughtError.message
    : 'Failed to process the video.';
};

const JOB_POLL_INTERVAL_MS = 700;

/** The helper no longer knows the job (expired or restarted helper). */
class HelperJobGoneError extends Error {}

const sleep = (ms: number) =>
  new Promise((resolve) => window.setTimeout(resolve, ms));

const waitForHelperJob = async (
  jobId: string,
  onStatus: (status: HelperJobStatus) => void
): Promise<DownloadVideoResponse> => {
  for (;;) {
    let status: HelperJobStatus;
    try {
      const response = await axios.get<HelperJobStatus>(
        `${HELPER_URL}/jobs/${jobId}`,
        { timeout: 10_000 }
      );
      status = response.data;
    } catch (caughtError) {
      if (
        axios.isAxiosError(caughtError) &&
        caughtError.response?.status === 404
      ) {
        throw new HelperJobGoneError('The helper no longer has this job.');
      }
      throw caughtError;
    }

    onStatus(status);

    if (status.phase === 'ready' && status.result) {
      return status.result;
    }
    if (status.phase === 'error') {
      throw new Error(status.error || 'Video processing failed.');
    }
    if (status.phase === 'cancelled') {
      throw new Error('The helper job was cancelled.');
    }

    await sleep(JOB_POLL_INTERVAL_MS);
  }
};

export const useVideoPublish = () => {
  const { address, publicKey, primaryName } = useAuth();
  const [job, setJob] = useState<PublishJobState>(defaultJobState);
  const [lastPublishedVideo, setLastPublishedVideo] =
    useState<VideoMetadata | null>(null);
  const apiVersionRef = useRef<number | null>(null);

  const canPublish = useMemo(
    () => Boolean(address && publicKey && primaryName),
    [address, primaryName, publicKey]
  );

  /** 2 when the helper has the /jobs API, 1 for an older helper. */
  const getHelperApiVersion = useCallback(async () => {
    if (apiVersionRef.current !== null) {
      return apiVersionRef.current;
    }
    const response = await axios.get<HelperHealthResponse>(helperHealthUrl, {
      timeout: 10_000,
    });
    apiVersionRef.current = response.data.apiVersion ?? 1;
    return apiVersionRef.current;
  }, []);

  const buildRequest = useCallback(
    (
      url: string,
      transcodePreset: VideoTranscodePreset,
      encoder: VideoEncoder
    ): DownloadVideoRequest | null => {
      if (!address || !publicKey || !primaryName) {
        return null;
      }
      return {
        url,
        address,
        publicKey,
        name: primaryName,
        identifier: buildIdentifier(url),
        encoder,
        transcodePreset,
      };
    },
    [address, primaryName, publicKey]
  );

  const createHelperJob = async (payload: DownloadVideoRequest) => {
    const response = await axios.post<HelperCreateJobResponse>(
      `${HELPER_URL}/jobs`,
      payload,
      { timeout: 30_000 }
    );
    return response.data.jobId;
  };

  /**
   * Start preparing a video in the helper ahead of time, so it downloads while
   * the creator approves the previous one. Returns null when the helper is too
   * old for this or the start failed; the video is then prepared on its turn.
   */
  const prepareInBackground = useCallback(
    async (
      url: string,
      transcodePreset: VideoTranscodePreset = 'balanced',
      encoder: VideoEncoder = 'h264'
    ) => {
      const payload = buildRequest(url.trim(), transcodePreset, encoder);
      if (!payload) return null;
      try {
        if ((await getHelperApiVersion()) < 2) return null;
        return await createHelperJob(payload);
      } catch {
        return null;
      }
    },
    [buildRequest, getHelperApiVersion]
  );

  const cancelHelperJob = useCallback(async (jobId: string) => {
    await axios
      .delete(`${HELPER_URL}/jobs/${jobId}`, { timeout: 10_000 })
      .catch(() => undefined);
  }, []);

  const showHelperStatus = (status: HelperJobStatus) => {
    setJob({
      phase: 'downloading',
      error: null,
      message: status.message,
      progress: status.progress,
    });
  };

  const prepareWithHelper = async (
    payload: DownloadVideoRequest,
    preparedJobId?: string | null
  ): Promise<DownloadVideoResponse> => {
    if ((await getHelperApiVersion()) < 2) {
      const response = await axios.post<DownloadVideoResponse>(
        `${HELPER_URL}/download`,
        payload,
        { timeout: 1000 * 60 * 60 * 6 }
      );
      return response.data;
    }

    if (preparedJobId) {
      try {
        return await waitForHelperJob(preparedJobId, showHelperStatus);
      } catch (caughtError) {
        if (!(caughtError instanceof HelperJobGoneError)) throw caughtError;
        // The early start expired; prepare it again now.
      }
    }

    const jobId = await createHelperJob(payload);
    return waitForHelperJob(jobId, showHelperStatus);
  };

  const publishVideoBundle = async (
    videoMetadata: VideoMetadata,
    downloadUrl: string,
    filename: string
  ) => {
    const { title, description } = toVideoPublishPayload(videoMetadata);
    const metadataBase64 = await objectToBase64(videoMetadata);

    try {
      const fileResponse = await fetch(downloadUrl);

      if (!fileResponse.ok) {
        throw new Error(
          'Unable to fetch the prepared video file from the local helper.'
        );
      }

      const blob = await fileResponse.blob();
      const file = new File([blob], filename, {
        type: blob.type || 'video/mp4',
      });

      return qortalRequest({
        action: 'PUBLISH_MULTIPLE_QDN_RESOURCES',
        resources: [
          {
            service: 'VIDEO',
            identifier: videoMetadata.identifier,
            name: videoMetadata.publisher.name,
            title,
            description,
            filename,
            file,
          },
          {
            service: 'JSON',
            identifier: videoMetadata.identifier,
            name: videoMetadata.publisher.name,
            title: `${title} metadata`,
            description: `Metadata for ${description}`,
            filename: 'metadata.json',
            data64: metadataBase64,
          },
        ],
      });
    } finally {
      await fetch(downloadUrl, {
        method: 'DELETE',
      }).catch(() => undefined);
    }
  };

  const publishVideo = async (
    url: string,
    transcodePreset: VideoTranscodePreset = 'balanced',
    encoder: VideoEncoder = 'h264',
    preparedJobId?: string | null
  ) => {
    const trimmedUrl = url.trim();

    if (!trimmedUrl) {
      setJob({
        phase: 'error',
        error: 'Please enter a YouTube URL.',
        message: null,
      });
      return null;
    }

    const payload = buildRequest(trimmedUrl, transcodePreset, encoder);

    if (!payload) {
      setJob({
        phase: 'error',
        error:
          'A Qortal name, address, and public key are required before publishing.',
        message: null,
      });
      return null;
    }

    setJob({
      phase: 'downloading',
      error: null,
      message: 'Downloading from YouTube and preparing your video.',
      progress: null,
    });

    try {
      const prepared = await prepareWithHelper(payload, preparedJobId);

      if (!prepared.downloadUrl || !prepared.videoMetadata.localFilename) {
        throw new Error(
          'Local helper did not return a downloadable video file.'
        );
      }

      setJob({
        phase: 'waiting-for-approval',
        error: null,
        message:
          'Waiting for Qortal approval to publish the video file and metadata.',
      });

      const publishedVideoMetadata: VideoMetadata = {
        ...prepared.videoMetadata,
        qdn: {
          service: 'VIDEO',
          name: prepared.videoMetadata.publisher.name,
          identifier: prepared.videoMetadata.identifier,
        },
      };

      await publishVideoBundle(
        publishedVideoMetadata,
        prepared.downloadUrl,
        prepared.videoMetadata.localFilename
      );

      setLastPublishedVideo(publishedVideoMetadata);
      setJob({
        phase: 'success',
        error: null,
        message:
          'Video submitted successfully. Processing... your video will appear in approximately 5 minutes.',
      });

      return {
        ...prepared,
        videoMetadata: publishedVideoMetadata,
      };
    } catch (caughtError) {
      const nextError = normalizePublishError(caughtError);

      setJob({
        phase: 'error',
        error: nextError,
        message: null,
      });
      return null;
    }
  };

  return {
    address,
    cancelHelperJob,
    canPublish,
    job,
    lastPublishedVideo,
    prepareInBackground,
    primaryName,
    publicKey,
    publishVideo,
  };
};
