import type { DetectedSource } from '../../src/types/sources.js';
import type { ImportedChapter, VideoMetadata } from '../../src/types/video.js';

/** The fields QVB reads from yt-dlp's video info (`--write-info-json`). */
export interface YtDlpInfo {
  id?: string;
  title?: string;
  fulltitle?: string;
  description?: string | null;
  duration?: number | null;
  thumbnail?: string | null;
  channel?: string | null;
  channel_url?: string | null;
  uploader?: string | null;
  uploader_url?: string | null;
  upload_date?: string | null;
  release_date?: string | null;
  timestamp?: number | null;
  release_timestamp?: number | null;
  tags?: unknown;
  categories?: unknown;
  chapters?: unknown;
  license?: string | null;
  language?: string | null;
  webpage_url?: string | null;
  was_live?: boolean | null;
}

const MAX_TAGS = 30;
const MAX_TAG_LENGTH = 60;
const MAX_CHAPTERS = 200;
const MAX_DESCRIPTION_LENGTH = 20_000;

const text = (value: unknown) =>
  typeof value === 'string' ? value.trim() : '';

const stringList = (value: unknown, max: number, maxLength: number) => {
  if (!Array.isArray(value)) return undefined;
  const seen = new Set<string>();
  const list: string[] = [];
  for (const item of value) {
    const entry = text(item).replace(/\s+/g, ' ').slice(0, maxLength);
    const key = entry.toLowerCase();
    if (!entry || seen.has(key)) continue;
    seen.add(key);
    list.push(entry);
    if (list.length >= max) break;
  }
  return list.length ? list : undefined;
};

const chapterList = (value: unknown): ImportedChapter[] | undefined => {
  if (!Array.isArray(value)) return undefined;
  const chapters = value
    .map((item) => {
      const record = (item ?? {}) as Record<string, unknown>;
      const startTime = Number(record.start_time);
      const title = text(record.title).slice(0, 200);
      return Number.isFinite(startTime) && title
        ? { startTime: Math.max(0, Math.round(startTime)), title }
        : null;
    })
    .filter((chapter): chapter is ImportedChapter => chapter !== null)
    .slice(0, MAX_CHAPTERS);
  return chapters.length ? chapters : undefined;
};

const isoFromSeconds = (value: unknown) => {
  const seconds = Number(value);
  if (!Number.isFinite(seconds) || seconds <= 0) return undefined;
  return new Date(seconds * 1000).toISOString();
};

const yyyymmdd = (value: unknown) => {
  const raw = text(value);
  return /^\d{8}$/.test(raw) ? raw : undefined;
};

type SourceFields = Pick<
  VideoMetadata,
  | 'title'
  | 'description'
  | 'duration'
  | 'channelName'
  | 'channelUrl'
  | 'originalPublishDate'
  | 'originalPublishedAt'
  | 'sourcePlatform'
  | 'sourceId'
  | 'sourceThumbnailUrl'
  | 'tags'
  | 'categories'
  | 'chapters'
  | 'license'
  | 'language'
>;

/** Everything QVB keeps from the source site, cleaned and size-limited. */
export const mapSourceInfo = (
  info: YtDlpInfo,
  source: DetectedSource,
  fallbackTitle: string
): SourceFields => {
  const timestamp = info.release_timestamp ?? info.timestamp;
  const thumbnail = text(info.thumbnail);

  return {
    title: text(info.title) || text(info.fulltitle) || fallbackTitle,
    description: text(info.description).slice(0, MAX_DESCRIPTION_LENGTH),
    duration:
      typeof info.duration === 'number' && Number.isFinite(info.duration)
        ? Math.round(info.duration)
        : null,
    channelName: text(info.channel) || text(info.uploader) || undefined,
    channelUrl: text(info.channel_url) || text(info.uploader_url) || undefined,
    originalPublishDate:
      yyyymmdd(info.upload_date) ||
      yyyymmdd(info.release_date) ||
      (isoFromSeconds(timestamp)?.slice(0, 10).replace(/-/g, '') ?? undefined),
    originalPublishedAt: isoFromSeconds(timestamp),
    sourcePlatform: source.platform,
    sourceId: text(info.id) || source.sourceId,
    sourceThumbnailUrl: /^https?:\/\//.test(thumbnail) ? thumbnail : undefined,
    tags: stringList(
      // Odysee (LBRY) marks internal flags as tags starting with "c:".
      Array.isArray(info.tags) && source.platform === 'odysee'
        ? info.tags.filter((tag) => !/^c:/i.test(text(tag)))
        : info.tags,
      MAX_TAGS,
      MAX_TAG_LENGTH
    ),
    categories: stringList(info.categories, 10, MAX_TAG_LENGTH),
    chapters: chapterList(info.chapters),
    license: text(info.license) || undefined,
    language: text(info.language) || undefined,
  };
};
