import type { SourcePlatform } from '../types/sources';
import { PLATFORM_LABELS } from '../types/sources';
import type { VideoMetadata } from '../types/video';

/**
 * Q-Tube's publishing format, read from the Q-Tube app on QDN (2026-12-18):
 * VIDEO `qtube_vid_<slug>_<id>` plus DOCUMENT `<same>_metadata`, whose QDN
 * description starts with `**category:N;subcategory:;code:XXXXX**`. Q-Tube
 * lists videos by searching DOCUMENT identifiers that start with qtube_vid_.
 */
export const QTUBE_VIDEO_BASE = 'qtube_vid_';

export const QTUBE_CATEGORIES: Array<{ id: number; name: string }> = [
  { id: 1, name: 'Movies' },
  { id: 2, name: 'Series' },
  { id: 3, name: 'Music' },
  { id: 4, name: 'Education' },
  { id: 5, name: 'Lifestyle' },
  { id: 6, name: 'Gaming' },
  { id: 7, name: 'Technology' },
  { id: 8, name: 'Sports' },
  { id: 9, name: 'News & Politics' },
  { id: 10, name: 'Cooking & Food' },
  { id: 11, name: 'Animation' },
  { id: 12, name: 'Science' },
  { id: 13, name: 'Health & Wellness' },
  { id: 14, name: 'DIY & Crafts' },
  { id: 15, name: 'Kids & Family' },
  { id: 16, name: 'Comedy' },
  { id: 17, name: 'Travel & Adventure' },
  { id: 18, name: 'Art & Design' },
  { id: 19, name: 'Nature & Environment' },
  { id: 20, name: 'Business & Finance' },
  { id: 21, name: 'Personal Development' },
  { id: 22, name: 'Religion' },
  { id: 23, name: 'History' },
  { id: 24, name: 'Anime' },
  { id: 25, name: 'Cartoons' },
  { id: 26, name: 'Qortal' },
  { id: 27, name: 'Paranormal' },
  { id: 28, name: 'Spirituality' },
  { id: 29, name: 'Privacy' },
  { id: 99, name: 'Other' },
];

export const QTUBE_DEFAULT_CATEGORY = 99;

/** Source site categories (YouTube, PeerTube, ...) to Q-Tube categories. */
const CATEGORY_MAP: Record<string, number> = {
  'film & animation': 1,
  films: 1,
  movies: 1,
  music: 3,
  education: 4,
  'howto & style': 14,
  'how to': 14,
  'people & blogs': 5,
  entertainment: 5,
  gaming: 6,
  'science & technology': 7,
  technology: 7,
  science: 12,
  sports: 8,
  'news & politics': 9,
  news: 9,
  'nonprofits & activism': 9,
  activism: 9,
  'autos & vehicles': 99,
  'pets & animals': 19,
  animals: 19,
  nature: 19,
  'travel & events': 17,
  travels: 17,
  comedy: 16,
  humor: 16,
  kids: 15,
  food: 10,
  art: 18,
  animation: 11,
  vehicles: 99,
};

export const guessQtubeCategory = (categories?: string[]) => {
  for (const category of categories ?? []) {
    const id = CATEGORY_MAP[category.trim().toLowerCase()];
    if (id) return id;
  }
  return QTUBE_DEFAULT_CATEGORY;
};

const slugifyTitle = (text: string, max = 30) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .trim()
    .slice(0, max);

const ID_CODES: Record<SourcePlatform, string> = {
  youtube: '',
  rumble: 'rb',
  odysee: 'od',
  bitchute: 'bc',
  peertube: 'pt',
  vimeo: 'vm',
  dailymotion: 'dm',
  substack: 'ss',
  web: 'wb',
};

const idPart = (platform: SourcePlatform, sourceId: string) => {
  const raw = sourceId.toLowerCase().replace(/[^a-z0-9]/g, '');
  return `${ID_CODES[platform]}${raw.slice(0, 11)}`;
};

/** `qtube_vid_<slug>_<id>`; with `_metadata` it stays within 64 characters. */
export const buildQtubeIdentifier = (
  title: string,
  platform: SourcePlatform,
  sourceId: string
) =>
  `${QTUBE_VIDEO_BASE}${slugifyTitle(title) || 'video'}_${idPart(
    platform,
    sourceId
  )}`;

export const randomCode = (length = 5) => {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  const values = crypto.getRandomValues(new Uint8Array(length));
  return Array.from(values, (value) => chars[value % chars.length]).join('');
};

const escapeHtml = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const linkify = (escaped: string) =>
  escaped.replace(
    /https?:\/\/[^\s<]+[^\s<.,;:!?)\]'"]/g,
    (url) =>
      `<a href="${url}" target="_blank" rel="noopener noreferrer">${url}</a>`
  );

const formatDate = (yyyymmdd?: string) =>
  yyyymmdd && /^\d{8}$/.test(yyyymmdd)
    ? `${yyyymmdd.slice(0, 4)}-${yyyymmdd.slice(4, 6)}-${yyyymmdd.slice(6, 8)}`
    : undefined;

const MAX_FULL_DESCRIPTION = 12_000;

/**
 * The source description plus a footer with everything Q-Tube has no field
 * for: where the video came from, the original channel and date, and tags.
 */
export const buildQtubeDescriptions = (video: VideoMetadata) => {
  const platform = PLATFORM_LABELS[video.sourcePlatform ?? 'youtube'];
  const footer = ['—'];
  if (video.sourceUrl) footer.push(`Source: ${video.sourceUrl}`);
  if (video.channelName) {
    footer.push(
      `Original channel: ${video.channelName}${
        video.channelUrl ? ` (${video.channelUrl})` : ''
      }`
    );
  }
  const date = formatDate(video.originalPublishDate);
  if (date) footer.push(`First published on ${platform}: ${date}`);
  if (video.license) footer.push(`License: ${video.license}`);
  if (video.tags?.length) {
    footer.push(
      `Tags: ${video.tags
        .slice(0, 15)
        .map((tag) => `#${tag.replace(/\s+/g, '')}`)
        .join(' ')}`
    );
  }
  footer.push(`Published to QDN by ${video.publisher.name}`);

  const body = video.description.trim();
  const fullDescription = `${body ? `${body}\n\n` : ''}${footer.join('\n')}`
    .slice(0, MAX_FULL_DESCRIPTION)
    .trim();
  const htmlDescription = fullDescription
    .split(/\n{2,}/)
    .map(
      (paragraph) =>
        `<p>${linkify(escapeHtml(paragraph)).replace(/\n/g, '<br>')}</p>`
    )
    .join('');

  return { fullDescription, htmlDescription };
};

export interface QtubeVideoDocument {
  title: string;
  version: 1;
  fullDescription: string;
  htmlDescription: string;
  videoImage: string;
  extracts: string[];
  videoReference: { name: string; identifier: string; service: 'VIDEO' };
  commentsId: string;
  category: number;
  subcategory: number | '';
  code: string;
  videoType: string;
  filename: string;
  fileSize: number;
  duration: number;
}

export interface QtubePublishPlan {
  videoIdentifier: string;
  metadataIdentifier: string;
  document: QtubeVideoDocument;
  /** QDN title for both resources (Q-Tube cuts at 50). */
  qdnTitle: string;
  /** QDN description for both resources, with the category prefix. */
  qdnDescription: string;
  code: string;
}

export const buildQtubePublishPlan = (input: {
  video: VideoMetadata;
  category: number;
  videoImage: string;
  extracts: string[];
  fileSize: number;
  code?: string;
}): QtubePublishPlan => {
  const { video } = input;
  const videoIdentifier = buildQtubeIdentifier(
    video.title,
    video.sourcePlatform ?? 'youtube',
    video.sourceId || video.videoId
  );
  const code = input.code ?? randomCode();
  const { fullDescription, htmlDescription } = buildQtubeDescriptions(video);
  const commentsPart = videoIdentifier.replace(QTUBE_VIDEO_BASE, '').slice(-11);
  const filenameStem =
    video.title.slice(0, 15).replace(/[^a-zA-Z0-9_]/g, '_') || 'video';

  return {
    videoIdentifier,
    metadataIdentifier: `${videoIdentifier}_metadata`,
    code,
    qdnTitle: video.title.slice(0, 50),
    qdnDescription: `**category:${input.category};subcategory:;code:${code}**${fullDescription.slice(
      0,
      150
    )}`,
    document: {
      title: video.title,
      version: 1,
      fullDescription,
      htmlDescription,
      videoImage: input.videoImage,
      extracts: input.extracts,
      videoReference: {
        name: video.publisher.name,
        identifier: videoIdentifier,
        service: 'VIDEO',
      },
      commentsId: `${QTUBE_VIDEO_BASE}_cm_${commentsPart}`,
      category: input.category,
      subcategory: '',
      code,
      videoType: 'video/mp4',
      filename: `${filenameStem}.mp4`,
      fileSize: input.fileSize,
      duration: video.duration ?? 0,
    },
  };
};
