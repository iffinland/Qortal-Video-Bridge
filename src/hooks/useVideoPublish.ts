import axios from 'axios';
import { objectToBase64, useAuth } from 'qapp-core';
import { useCallback, useMemo, useRef, useState } from 'react';
import { getHelperUrl } from '../config/helper';
import type {
  HelperCreateJobResponse,
  HelperHealthResponse,
  HelperJobStatus,
} from '../types/helper';
import {
  buildQtubePublishPlan,
  guessQtubeCategory,
  QTUBE_VIDEO_BASE,
} from '../utils/qtube';
import type {
  DownloadVideoRequest,
  ImportOptions,
  DownloadVideoResponse,
  PublishJobState,
  VideoMetadata,
} from '../types/video';
import { buildIdentifier, DEFAULT_IMPORT_OPTIONS } from '../types/video';
import type { QtubePublishPlan } from '../utils/qtube';
import { fitQvbMetadata, shrinkImageInBrowser } from '../utils/qvbMetadataSize';

const HELPER_URL = getHelperUrl();

type PublishMultipleRequest = Extract<
  Parameters<typeof qortalRequest>[0],
  { action: 'PUBLISH_MULTIPLE_QDN_RESOURCES' }
>;
type ResourceToPublish = PublishMultipleRequest['resources'][number];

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
    const failed = nestedError?.unsuccessfulPublishes;
    if (Array.isArray(failed) && failed.length > 0) {
      const parts = failed.map((item: Record<string, unknown>) => {
        const what = [item.service, item.identifier].filter(Boolean).join(' ');
        return item.reason ? `${what}: ${String(item.reason)}` : what;
      });
      return `Qortal did not publish everything. ${parts.join('; ')}`;
    }
    const message =
      (typeof record.message === 'string' && record.message) ||
      (typeof nestedError?.message === 'string' && nestedError.message) ||
      (typeof record.error === 'string' && record.error) ||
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
  const [job, setJobState] = useState<PublishJobState>(defaultJobState);
  // The queue reads the result right after publishVideo resolves, before React
  // re-renders, so keep the newest state in a ref as well.
  const latestJobRef = useRef<PublishJobState>(defaultJobState);
  const setJob = useCallback((next: PublishJobState) => {
    latestJobRef.current = next;
    setJobState(next);
  }, []);
  const getLatestJob = useCallback(() => latestJobRef.current, []);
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
    (url: string, options: ImportOptions): DownloadVideoRequest | null => {
      if (!address || !publicKey || !primaryName) {
        return null;
      }
      return {
        url,
        address,
        publicKey,
        name: primaryName,
        identifier: buildIdentifier(url),
        encoder: options.encoder,
        transcodePreset: options.transcodePreset,
        qtube: options.qtube,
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
    async (url: string, options: ImportOptions = DEFAULT_IMPORT_OPTIONS) => {
      const payload = buildRequest(url.trim(), options);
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

  /** Refuse to overwrite a Q-Tube video this name already published. */
  const assertNotOnQtube = async (name: string, metadataIdentifier: string) => {
    const found = (await qortalRequest({
      action: 'SEARCH_QDN_RESOURCES',
      service: 'DOCUMENT',
      name,
      identifier: metadataIdentifier,
      exactMatchNames: true,
      mode: 'ALL',
      limit: 5,
    })) as Array<{ identifier?: string; name?: string }>;
    const exists = Array.isArray(found)
      ? found.some(
          (resource) =>
            resource.identifier === metadataIdentifier &&
            resource.name?.toLowerCase() === name.toLowerCase()
        )
      : false;
    if (exists) {
      throw new Error(
        'This video is already on Q-Tube under your name. It was not published again.'
      );
    }
  };

  const publishVideoBundle = async (
    videoMetadata: VideoMetadata,
    downloadUrl: string,
    filename: string,
    qtube?: { plan: QtubePublishPlan }
  ) => {
    const { title, description } = toVideoPublishPayload(videoMetadata);
    // Qortal's JSON resources hold at most 25 KiB, so QVB's own copy may get a
    // smaller cover; the video and the Q-Tube page keep the full one.
    const metadataBase64 = await objectToBase64(
      await fitQvbMetadata(videoMetadata, shrinkImageInBrowser)
    );
    const name = videoMetadata.publisher.name;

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

      const qvbMetadataResource: ResourceToPublish = {
        service: 'JSON',
        identifier: videoMetadata.identifier,
        name,
        title: `${title} metadata`,
        description: `Metadata for ${description}`,
        filename: 'metadata.json',
        data64: metadataBase64,
      };

      if (!qtube) {
        return qortalRequest({
          action: 'PUBLISH_MULTIPLE_QDN_RESOURCES',
          resources: [
            {
              service: 'VIDEO',
              identifier: videoMetadata.identifier,
              name,
              title,
              description,
              filename,
              file,
            },
            qvbMetadataResource,
          ],
        });
      }

      // One upload: the VIDEO gets Q-Tube's name, and both Q-Tube's DOCUMENT
      // and QVB's own JSON point to it.
      const { plan } = qtube;
      const qtubeTags = {
        tags: [QTUBE_VIDEO_BASE],
        tag1: QTUBE_VIDEO_BASE,
      };
      return qortalRequest({
        action: 'PUBLISH_MULTIPLE_QDN_RESOURCES',
        resources: [
          {
            service: 'VIDEO',
            identifier: plan.videoIdentifier,
            name,
            title: plan.qdnTitle,
            description: plan.qdnDescription,
            filename: plan.document.filename,
            file,
            ...qtubeTags,
          } as ResourceToPublish,
          {
            service: 'DOCUMENT',
            identifier: plan.metadataIdentifier,
            name,
            title: plan.qdnTitle,
            description: plan.qdnDescription,
            filename: 'video_metadata.json',
            data64: await objectToBase64(plan.document),
            code: plan.code,
            ...qtubeTags,
          } as ResourceToPublish,
          qvbMetadataResource,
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
    options: ImportOptions = DEFAULT_IMPORT_OPTIONS,
    preparedJobId?: string | null
  ) => {
    const trimmedUrl = url.trim();

    if (!trimmedUrl) {
      setJob({
        phase: 'error',
        error: 'Please enter a video link.',
        message: null,
      });
      return null;
    }

    const payload = buildRequest(trimmedUrl, options);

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
      message: 'Downloading and preparing your video.',
      progress: null,
    });

    try {
      const prepared = await prepareWithHelper(payload, preparedJobId);

      if (!prepared.downloadUrl || !prepared.videoMetadata.localFilename) {
        throw new Error(
          'Local helper did not return a downloadable video file.'
        );
      }

      const prepareQtube = async () => {
        const video = prepared.videoMetadata;
        const category =
          options.qtubeCategory === 'auto'
            ? guessQtubeCategory(video.categories)
            : options.qtubeCategory;
        const extracts = prepared.qtubeExtracts ?? [];
        const videoImage = video.thumbnailUrl?.startsWith('data:')
          ? video.thumbnailUrl
          : extracts[0];
        if (!videoImage) {
          throw new Error(
            'Q-Tube needs a cover image, and the helper could not make one. Update the helper and try again, or publish without Q-Tube.'
          );
        }
        const plan = buildQtubePublishPlan({
          video,
          category,
          videoImage,
          extracts,
          fileSize: prepared.fileSize ?? 0,
        });
        await assertNotOnQtube(video.publisher.name, plan.metadataIdentifier);
        return plan;
      };
      const qtubePlan = options.qtube ? await prepareQtube() : null;

      setJob({
        phase: 'waiting-for-approval',
        error: null,
        message: qtubePlan
          ? 'Waiting for Qortal approval to publish the video, its Q-Tube page and metadata.'
          : 'Waiting for Qortal approval to publish the video file and metadata.',
      });

      const publishedVideoMetadata: VideoMetadata = {
        ...prepared.videoMetadata,
        qdn: {
          service: 'VIDEO',
          name: prepared.videoMetadata.publisher.name,
          identifier:
            qtubePlan?.videoIdentifier ?? prepared.videoMetadata.identifier,
        },
        ...(qtubePlan
          ? {
              qtube: {
                metadataIdentifier: qtubePlan.metadataIdentifier,
                category: qtubePlan.document.category,
              },
            }
          : {}),
      };

      await publishVideoBundle(
        publishedVideoMetadata,
        prepared.downloadUrl,
        prepared.videoMetadata.localFilename,
        qtubePlan ? { plan: qtubePlan } : undefined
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
    getLatestJob,
    job,
    lastPublishedVideo,
    prepareInBackground,
    primaryName,
    publicKey,
    publishVideo,
  };
};
