import type {
  DownloadVideoResponse,
  VideoEncoder,
  VideoTranscodePreset,
} from './video.js';

/** Version of the helper HTTP API. 2 adds the /jobs endpoints with progress. */
export const HELPER_API_VERSION = 2;

export interface HelperDependencyStatus {
  available: boolean;
  binary: string;
  error?: string;
  /** Helpers from 1.2 on: the tool is being installed, with progress 0..1. */
  state?: 'checking' | 'downloading' | 'ready' | 'missing';
  progress?: number;
  version?: string;
}

export interface HelperHealthResponse {
  ok: boolean;
  apiVersion?: number;
  port: number;
  preparedDownloads: number;
  activeJobs: number;
  queuedJobs: number;
  mode: 'local';
  /** Helper release version, from 1.2 on. */
  helperVersion?: string;
  /** The helper's own setup page. */
  setupUrl?: string;
  maxVideoDurationSeconds: number;
  helperUrl: string;
  defaultPreset: VideoTranscodePreset;
  availablePresets: VideoTranscodePreset[];
  defaultEncoder?: VideoEncoder;
  availableEncoders?: VideoEncoder[];
  dependencies: {
    ytDlp: HelperDependencyStatus;
    ffmpeg: HelperDependencyStatus;
  };
}

export interface HelperCleanupResponse {
  success: boolean;
  clearedPreparedDownloads: number;
}

export type HelperJobPhase =
  | 'queued'
  | 'downloading'
  | 'processing'
  | 'ready'
  | 'error'
  | 'cancelled';

/** How the helper turned the source into the publish file. */
export type HelperProcessingMode = 'copy' | 'audio-only' | 'transcode';

export interface HelperJobStatus {
  jobId: string;
  phase: HelperJobPhase;
  /** 0..1 within the current phase, null when unknown. */
  progress: number | null;
  message: string;
  error?: string;
  processing?: HelperProcessingMode;
  result?: DownloadVideoResponse;
}

export interface HelperCreateJobResponse {
  jobId: string;
}
