import type { SourcePlatform } from './sources.js';
import { detectSource, sourceIdentifierPart } from './sources.js';

export interface ImportedChapter {
  startTime: number;
  title: string;
}

export interface VideoMetadata {
  videoId: string;
  sourceUrl: string;
  title: string;
  description: string;
  descriptionHtml?: string;
  duration: number | null;
  identifier: string;
  thumbnailUrl?: string;
  qdnThumbnail?: {
    service: 'THUMBNAIL';
    name: string;
    identifier: string;
  };
  channelName?: string;
  /** YYYYMMDD, as the source site reports it. */
  originalPublishDate?: string;
  /** Exact original publish time (ISO 8601), when the source gives one. */
  originalPublishedAt?: string;
  /** Imported videos: the site the video came from. */
  sourcePlatform?: SourcePlatform;
  sourceId?: string;
  channelUrl?: string;
  /** The source site's own thumbnail address; thumbnailUrl holds a copy. */
  sourceThumbnailUrl?: string;
  tags?: string[];
  categories?: string[];
  chapters?: ImportedChapter[];
  license?: string;
  language?: string;
  /** Set when the video was also published for Q-Tube. */
  qtube?: {
    metadataIdentifier: string;
    category: number;
  };
  performer?: string;
  playlist?: string;
  publishedDate?: string;
  sourceType?: 'youtube' | 'upload' | 'qtube' | 'bridge';
  stats?: {
    likes: number;
    shares: number;
    tips: number;
  };
  publisher: {
    name: string;
    address: string;
    publicKey: string;
  };
  qdn: {
    service: 'VIDEO';
    name: string;
    identifier: string;
  };
  createdAt: string;
  localFilename?: string;
  encoder?: VideoEncoder;
  transcodePreset?: VideoTranscodePreset;
}

/** Output video codec. h264 is the fast default; av1 is smaller but much slower to encode. */
export type VideoEncoder = 'h264' | 'av1';
export type VideoTranscodePreset = 'small' | 'balanced' | 'high-quality';

/** A Q-Tube category id, or 'auto' to pick one from the source's categories. */
export type QtubeCategoryChoice = number | 'auto';

/** How one link is imported. */
export interface ImportOptions {
  transcodePreset: VideoTranscodePreset;
  encoder: VideoEncoder;
  /** Also publish so the video shows in Q-Tube right away. */
  qtube: boolean;
  qtubeCategory: QtubeCategoryChoice;
}

export const DEFAULT_IMPORT_OPTIONS: ImportOptions = {
  transcodePreset: 'balanced',
  encoder: 'h264',
  qtube: false,
  qtubeCategory: 'auto',
};

export interface DownloadVideoRequest {
  url: string;
  name: string;
  address: string;
  publicKey: string;
  identifier?: string;
  encoder?: VideoEncoder;
  transcodePreset?: VideoTranscodePreset;
  /** Also prepare what Q-Tube needs (hover preview frames). */
  qtube?: boolean;
}

export interface DownloadVideoResponse {
  success: boolean;
  message: string;
  identifier: string;
  downloadId?: string;
  downloadUrl?: string;
  qdnUrl?: string;
  publishResponse?: unknown;
  videoMetadata: VideoMetadata;
  /** Size of the prepared file in bytes. */
  fileSize?: number;
  /** Hover preview frames (JPEG data URLs) when Q-Tube was requested. */
  qtubeExtracts?: string[];
}

export interface PublishJobState {
  phase:
    | 'idle'
    | 'downloading'
    | 'preparing-upload'
    | 'waiting-for-approval'
    | 'publishing-metadata'
    | 'success'
    | 'error';
  message: string | null;
  error: string | null;
  /** 0..1 within the current helper step, when known. */
  progress?: number | null;
}

export interface VideoTranscodePresetOption {
  key: VideoTranscodePreset;
  label: string;
  description: string;
}

export interface VideoEncoderOption {
  key: VideoEncoder;
  label: string;
  description: string;
}

export const VIDEO_IDENTIFIER_PREFIX = 'qvb';
export const VIDEO_ENTITY_TYPE = 'youtube-video';
export const PUBLISHED_VIDEO_LIST_NAME = 'published-youtube-videos';

const sanitizeIdentifierPart = (value: string) =>
  value
    .toLowerCase()
    .replace(/https?:\/\//g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 36)
    .replace(/-+$/g, '');

/** `qvb-<source part>-<time>`; YouTube keeps the old `qvb-<id>-<time>` form. */
export const buildIdentifier = (url: string, title?: string) => {
  const source = detectSource(url);
  const part =
    (source && sourceIdentifierPart(source)) ||
    sanitizeIdentifierPart(title || url) ||
    'video';

  return `${VIDEO_IDENTIFIER_PREFIX}-${part}-${Date.now()}`;
};
