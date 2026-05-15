const DATA_ROOT = './data';
const SITE_OWNER_ADDRESS = 'QRQcRdEGMhWkTemAfz5MM9DkxWAiDt8qUa';
const WEBSITE_QORTAL_NAME = 'Qortal-Video-Bridge';
const CREATOR_APP_LINK = 'qortal://APP/Qortal-Video-Bridge';
const BLOG_PREFIX = 'qvb_blog_';
const VIDEO_POST_PREFIX = 'qvb_video_';
const COMMENT_PREFIX = 'qvb_comment_';
const LIKE_PREFIX = 'qvb_like_';
const DOCUMENT_SERVICE = 'DOCUMENT';
const THUMBNAIL_SERVICE = 'THUMBNAIL';
const VIDEO_SERVICE = 'VIDEO';
const PAGE_SIZE = 5;
const MAX_QDN_IDENTIFIER_LENGTH = 64;
const MAX_QDN_TITLE_LENGTH = 80;
const MAX_QDN_DESCRIPTION_LENGTH = 240;

const state = {
  blogOffset: 0,
  currentUser: { address: '', name: '', names: [] },
  gallery: {
    page: 1,
    pageSize: 9,
    playlist: '',
    searchQuery: '',
    sortOrder: 'newest',
  },
  isOwner: false,
  posts: [],
  videos: [],
};

const query = (selector) => document.querySelector(selector);
const queryAll = (selector) => Array.from(document.querySelectorAll(selector));
let feedbackTimer = null;

const escapeHtml = (value = '') =>
  String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');

const toPlainText = (html = '') =>
  String(html)
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const toSummary = (value = '', maxLength = 150) => {
  const normalized = toPlainText(value).trim();
  if (normalized.length <= maxLength) return normalized;
  return `${normalized.slice(0, maxLength - 3).trim()}...`;
};

const toQdnText = (value = '', maxLength = MAX_QDN_DESCRIPTION_LENGTH) => {
  const normalized = String(value || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (normalized.length <= maxLength) return normalized;
  return `${normalized.slice(0, Math.max(0, maxLength - 3)).trim()}...`;
};

const sanitizeIdentifierSegment = (value = '') =>
  String(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 36);

const createShortId = () => Math.random().toString(36).slice(2, 10);

const fileToDataUrl = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read selected file.'));
    reader.readAsDataURL(file);
  });

const encodeObjectToBase64 = (payload) =>
  btoa(unescape(encodeURIComponent(JSON.stringify(payload))));

const decodePathPart = (value = '') => {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
};

const fetchJson = async (path) => {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`Failed to load ${path}`);
  return response.json();
};

const requestQortal = async (payload) => {
  if (typeof window.qortalRequest === 'function') {
    return window.qortalRequest(payload);
  }

  if (typeof qortalRequest === 'function') {
    return qortalRequest(payload);
  }

  throw new Error('Qortal request API is not available.');
};

const showFeedback = (message, status = 'success') => {
  const safeStatus = status === 'error' ? 'error' : 'success';
  let badge = query('[data-feedback-badge]');
  if (!badge) {
    badge = document.createElement('div');
    badge.dataset.feedbackBadge = '';
    badge.setAttribute('role', 'status');
    badge.setAttribute('aria-live', 'polite');
    document.body.appendChild(badge);
  }

  badge.className = `feedback-badge ${safeStatus}`;
  badge.textContent = message;
  badge.hidden = false;

  clearTimeout(feedbackTimer);
  feedbackTimer = window.setTimeout(() => {
    badge.hidden = true;
  }, 2800);
};

const copyToClipboard = async (value) => {
  if (!value) {
    throw new Error('Nothing to copy.');
  }

  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(value);
    return;
  }

  const textarea = document.createElement('textarea');
  textarea.value = value;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.left = '-9999px';
  document.body.appendChild(textarea);
  textarea.select();
  const copied = document.execCommand('copy');
  textarea.remove();

  if (!copied) {
    throw new Error('Clipboard copy failed.');
  }
};

const tryRequestQortal = async (payload, fallback = null) => {
  try {
    return await requestQortal(payload);
  } catch {
    return fallback;
  }
};

const normalizeDate = (value) => {
  const date = new Date(value || Date.now());
  if (Number.isNaN(date.getTime())) return new Date().toLocaleDateString();
  return date.toLocaleDateString();
};

const formatQortDate = (value) => {
  const date = new Date(value || Date.now());
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString();
};

const getCurrentUserProfile = async () => {
  const account = await tryRequestQortal({ action: 'GET_USER_ACCOUNT' });
  if (!account?.address) return { address: '', name: '', names: [] };

  const namesResponse = await tryRequestQortal(
    {
      action: 'GET_ACCOUNT_NAMES',
      address: account.address,
      limit: 20,
      offset: 0,
      reverse: false,
    },
    []
  );
  const names = Array.isArray(namesResponse)
    ? namesResponse
        .map((entry) => (typeof entry === 'string' ? entry : entry?.name))
        .filter(Boolean)
    : [];

  return {
    address: account.address,
    name: names[0] || '',
    names,
  };
};

const buildIdentifier = (prefix, title) =>
  `${prefix}${sanitizeIdentifierSegment(title) || 'entry'}_${Date.now().toString(36)}_${createShortId()}`.slice(
    0,
    MAX_QDN_IDENTIFIER_LENGTH
  );

const withIdentifierSuffix = (identifier, suffix) =>
  `${String(identifier).slice(0, MAX_QDN_IDENTIFIER_LENGTH - suffix.length)}${suffix}`;

const normalizeBlogPost = (payload = {}, summary = {}) => {
  const identifier = payload.identifier || summary.identifier || payload.id;
  if (!identifier) return null;

  const contentHtml = payload.contentHtml || payload.content || '';
  return {
    id: identifier,
    identifier,
    title: payload.title || summary.metadata?.title || 'Untitled post',
    tagline: payload.tagline || payload.category || 'Blog',
    summary:
      payload.summary || toSummary(contentHtml || payload.description || ''),
    contentHtml,
    thumbnailUrl: payload.thumbnailUrl || '',
    authorName: payload.authorName || summary.name || '',
    authorAddress: payload.authorAddress || '',
    created: Number(payload.created || summary.created || Date.now()),
    updated: Number(
      payload.updated || summary.updated || payload.created || Date.now()
    ),
  };
};

const normalizeVideoPost = (payload = {}, summary = {}) => {
  const identifier = payload.identifier || summary.identifier || payload.id;
  if (!identifier) return null;

  return {
    id: identifier,
    identifier,
    title: payload.title || summary.metadata?.title || 'Untitled video',
    category: payload.category || 'Video',
    excerpt:
      payload.excerpt ||
      payload.summary ||
      toSummary(payload.description || ''),
    description: payload.description || payload.descriptionHtml || '',
    descriptionText: payload.descriptionText || toPlainText(payload.description || payload.descriptionHtml || ''),
    thumbnailUrl: payload.thumbnailUrl || '',
    qdnPath: payload.qdnPath || buildQdnPath(payload.qdnVideo),
    qdnVideo: payload.qdnVideo || parseVideoResource(payload.sourceUrl) || null,
    sourceUrl: payload.sourceUrl || '',
    performer: payload.performer || '',
    playlist: payload.playlist || '',
    publishedDate: payload.publishedDate || payload.created || summary.created || Date.now(),
    publisher: payload.publisher || payload.authorName || summary.name || '',
    duration: payload.duration || '',
    visibility: payload.visibility || 'Public',
    authorName: payload.authorName || summary.name || '',
    authorAddress: payload.authorAddress || '',
    created: Number(payload.created || summary.created || Date.now()),
    updated: Number(
      payload.updated || summary.updated || payload.created || Date.now()
    ),
  };
};

const fetchResourcePage = async (prefix) =>
  tryRequestQortal(
    {
      action: 'SEARCH_QDN_RESOURCES',
      service: DOCUMENT_SERVICE,
      mode: 'ALL',
      identifier: prefix,
      prefix: true,
      limit: 100,
      offset: 0,
      reverse: true,
      includeMetadata: true,
      excludeBlocked: true,
      exactMatchNames: false,
    },
    []
  );

const fetchDocumentResource = async (summary) =>
  requestQortal({
    action: 'FETCH_QDN_RESOURCE',
    service: DOCUMENT_SERVICE,
    name: summary.name,
    identifier: summary.identifier,
  });

const fetchQdnCollection = async (prefix, normalizer) => {
  const summaries = await fetchResourcePage(prefix);
  if (!Array.isArray(summaries) || summaries.length === 0) return [];

  const resolved = await Promise.all(
    summaries.map(async (summary) => {
      try {
        return normalizer(await fetchDocumentResource(summary), summary);
      } catch {
        return null;
      }
    })
  );

  return resolved.filter(Boolean).sort((a, b) => b.created - a.created);
};

const loadFallbackPosts = async () => {
  const posts = await fetchJson(`${DATA_ROOT}/posts.json`);
  const resolved = await Promise.all(
    posts.map(async (post) => {
      let contentHtml = '';
      if (post.contentPath) {
        try {
          contentHtml = await (await fetch(post.contentPath)).text();
        } catch {
          contentHtml = '';
        }
      }

      return normalizeBlogPost({
        ...post,
        identifier: post.id,
        contentHtml,
        created: Date.now() - posts.indexOf(post) * 60000,
      });
    })
  );

  return resolved.filter(Boolean);
};

const loadFallbackVideos = async () => {
  const videos = await fetchJson(`${DATA_ROOT}/videos.json`);
  return videos
    .map((video, index) =>
      normalizeVideoPost({
        ...video,
        identifier: video.id,
        created: Date.now() - index * 60000,
      })
    )
    .filter(Boolean);
};

const loadContent = async () => {
  const [qdnPosts, qdnVideos, fallbackPosts, fallbackVideos] =
    await Promise.all([
      fetchQdnCollection(BLOG_PREFIX, normalizeBlogPost),
      fetchQdnCollection(VIDEO_POST_PREFIX, normalizeVideoPost),
      loadFallbackPosts(),
      loadFallbackVideos(),
    ]);

  state.posts = qdnPosts.length ? qdnPosts : fallbackPosts;
  state.videos = qdnVideos.length ? qdnVideos : fallbackVideos;
};

const getVideoDetailPath = (videoId) =>
  `./video.html?id=${encodeURIComponent(videoId)}`;

const getBlogDetailPath = (postId) =>
  `./blog.html?id=${encodeURIComponent(postId)}`;

const encodeQortalComponent = (value = '') =>
  encodeURIComponent(String(value)).replace(/\+/g, '%20');

const getQortalWebsitePageLink = (page, id) =>
  `qortal://WEBSITE/${encodeQortalComponent(WEBSITE_QORTAL_NAME)}/${page}?id=${encodeURIComponent(id)}`;

const getShareLink = (type, id) =>
  type === 'video'
    ? getQortalWebsitePageLink('video.html', id)
    : getQortalWebsitePageLink('blog.html', id);

const createVideoMarkup = (
  video,
  { controls = true, autoplay = false } = {}
) => {
  const source = video?.qdnPath || buildQdnPath(video?.qdnVideo);
  if (!source) {
    return `
      <div class="video-placeholder">
        <div>
          <strong>Video path not configured yet.</strong>
          <p>Add a QDN video URI, Q-Tube share link, or uploaded video resource.</p>
        </div>
      </div>
    `;
  }

  return `
    <div class="video-frame">
      <video
        src="${escapeHtml(source)}"
        ${controls ? 'controls' : ''}
        ${autoplay ? 'autoplay muted playsinline' : 'preload="metadata"'}
        poster="${escapeHtml(video.thumbnailUrl || '')}"
      ></video>
    </div>
  `;
};

const renderThumbnail = (item, type) => {
  if (type === 'video') return createVideoMarkup(item, { controls: false });
  if (item.thumbnailUrl) {
    return `<img class="entry-thumb" src="${escapeHtml(item.thumbnailUrl)}" alt="" />`;
  }
  return `<div class="entry-thumb placeholder-thumb">${escapeHtml(item.tagline || 'Blog')}</div>`;
};

const renderEntryCard = (item, type) => {
  const detailPath =
    type === 'video' ? getVideoDetailPath(item.id) : getBlogDetailPath(item.id);
  const eyebrow = type === 'video' ? item.category : item.tagline;
  const summary = type === 'video' ? item.excerpt : item.summary;

  return `
    <article class="entry-card">
      ${renderThumbnail(item, type)}
      <div class="entry-copy">
        <p class="eyebrow">${escapeHtml(eyebrow || type)}</p>
        <h3>${escapeHtml(item.title)}</h3>
        <p>${escapeHtml(summary || '')}</p>
        <div class="meta-row">
          <a class="button button-primary" href="${detailPath}">Read More</a>
          <button class="button button-secondary" data-action-modal="${type}" data-id="${escapeHtml(item.id)}">Quick Actions</button>
        </div>
      </div>
    </article>
  `;
};

const formatDate = (value) => {
  const date = new Date(value || Date.now());
  if (Number.isNaN(date.getTime())) return 'No date selected';
  return date.toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
};

const truncate = (value = '', maxLength = 300) => {
  const normalized = String(value || '').trim();
  if (normalized.length <= maxLength) return normalized;
  return `${normalized.slice(0, maxLength - 3).trim()}...`;
};

const getFilteredGalleryVideos = () => {
  const searchQuery = state.gallery.searchQuery.toLowerCase().trim();
  const playlist = state.gallery.playlist;
  const sorted = [...state.videos].sort((a, b) => {
    const left = Number(a.created || 0);
    const right = Number(b.created || 0);
    return state.gallery.sortOrder === 'oldest' ? left - right : right - left;
  });

  return sorted.filter((video) => {
    const matchesPlaylist = !playlist || video.playlist === playlist;
    const haystack = [
      video.title,
      video.description,
      video.descriptionText,
      video.excerpt,
      video.performer,
      video.playlist,
    ]
      .join(' ')
      .toLowerCase();
    return matchesPlaylist && (!searchQuery || haystack.includes(searchQuery));
  });
};

const renderVideoGalleryCard = (video) => {
  const detailPath = getVideoDetailPath(video.id);
  const description = truncate(
    video.descriptionText || toPlainText(video.description) || video.excerpt || ''
  );
  const chatLink = buildChatLink(video);

  return `
    <article class="video-gallery-card">
      <a class="video-card-media" href="${detailPath}" aria-label="Open ${escapeHtml(video.title)}">
        ${
          video.thumbnailUrl
            ? `<img src="${escapeHtml(video.thumbnailUrl)}" alt="${escapeHtml(video.title)} thumbnail" />`
            : createVideoMarkup(video, { controls: false })
        }
        <span class="play-badge">Play</span>
      </a>
      <div class="video-card-body">
        <div>
          <p class="meta-muted">${formatDate(video.publishedDate || video.created)}</p>
          <h3>${escapeHtml(video.title || 'Untitled video')}</h3>
        </div>
        ${video.performer ? `<p class="performer">${escapeHtml(video.performer)}</p>` : ''}
        ${video.playlist ? `<p class="playlist">${escapeHtml(video.playlist)}</p>` : ''}
        <p>${escapeHtml(description || 'No description added yet.')}</p>
        ${state.isOwner ? `<button class="icon-text-button" data-edit-video="${escapeHtml(video.id)}" type="button">Edit</button>` : ''}
      </div>
      <div class="video-card-actions">
        <button type="button" data-like="video" data-id="${escapeHtml(video.id)}" title="Like">Like <span data-like-count="${escapeHtml(video.id)}">0</span></button>
        <button type="button" data-copy="${escapeHtml(getShareLink('video', video.id))}" title="Share">Share</button>
        ${chatLink ? `<button type="button" data-copy="${escapeHtml(chatLink)}" title="Copy chat embed link">CHAT</button>` : ''}
        <button type="button" data-tip-owner title="Send tip">Tip</button>
        <button type="button" data-comments="video" data-id="${escapeHtml(video.id)}" title="Comments">Comments</button>
      </div>
    </article>
  `;
};

const renderHome = () => {
  const postsContainer = query('#latest-posts');
  const videosContainer = query('#latest-videos');
  if (postsContainer) {
    postsContainer.innerHTML = state.posts
      .slice(0, 3)
      .map((post) => renderEntryCard(post, 'blog'))
      .join('');
  }

  if (videosContainer) {
    videosContainer.innerHTML = state.videos
      .slice(0, 3)
      .map((video) => renderEntryCard(video, 'video'))
      .join('');
  }
};

const renderBlog = () => {
  const list = query('#blog-list');
  const detail = query('#blog-detail');
  const loadMore = query('#blog-load-more');
  const params = new URLSearchParams(window.location.search);
  const detailId = params.get('id');

  if (detail && detailId) {
    const post = state.posts.find((entry) => entry.id === detailId);
    detail.innerHTML = post
      ? `
        <article class="detail-card full-post">
          ${renderThumbnail(post, 'blog')}
          <div class="detail-copy">
            <p class="eyebrow">${escapeHtml(post.tagline)}</p>
            <h1>${escapeHtml(post.title)}</h1>
            <p class="meta-muted">${formatQortDate(post.created)} by ${escapeHtml(post.authorName || 'VideoBox Bridge')}</p>
            <div class="rich-content">${post.contentHtml || escapeHtml(post.summary)}</div>
            <div class="meta-row">
              <button class="button button-secondary" data-action-modal="blog" data-id="${escapeHtml(post.id)}">Quick Actions</button>
              ${state.isOwner ? `<button class="button button-secondary" data-edit-blog="${escapeHtml(post.id)}">Edit Post</button>` : ''}
            </div>
          </div>
        </article>
      `
      : `<section class="empty-state">Blog post not found.</section>`;
    return;
  }

  if (!list) return;
  const page = state.posts.slice(0, state.blogOffset + PAGE_SIZE);
  list.innerHTML = page.map((post) => renderEntryCard(post, 'blog')).join('');
  if (loadMore) {
    loadMore.hidden = page.length >= state.posts.length;
    loadMore.onclick = () => {
      state.blogOffset += PAGE_SIZE;
      renderBlog();
    };
  }
};

const renderGallery = () => {
  const container = query('#gallery-grid');
  if (!container) return;

  const playlistSelect = query('#video-playlist');
  if (playlistSelect) {
    const currentValue = playlistSelect.value || state.gallery.playlist;
    const playlists = [...new Set(state.videos.map((video) => video.playlist).filter(Boolean))].sort((a, b) =>
      a.localeCompare(b)
    );
    playlistSelect.innerHTML = [
      '<option value="">All playlists</option>',
      ...playlists.map(
        (playlist) =>
          `<option value="${escapeHtml(playlist)}">${escapeHtml(playlist)}</option>`
      ),
    ].join('');
    playlistSelect.value = currentValue;
  }

  const videos = getFilteredGalleryVideos();
  const totalPages = Math.max(1, Math.ceil(videos.length / state.gallery.pageSize));
  state.gallery.page = Math.min(state.gallery.page, totalPages);
  const start = (state.gallery.page - 1) * state.gallery.pageSize;
  const pageVideos = videos.slice(start, start + state.gallery.pageSize);

  container.innerHTML = pageVideos.length
    ? pageVideos.map((video) => renderVideoGalleryCard(video)).join('')
    : '<section class="empty-state">No videos found.</section>';
  void hydrateGalleryLikeCounts(pageVideos);

  const pageStatus = query('#video-page-status');
  const prevButton = query('#video-prev-page');
  const nextButton = query('#video-next-page');
  if (pageStatus) pageStatus.textContent = `Page ${state.gallery.page} of ${totalPages}`;
  if (prevButton) prevButton.disabled = state.gallery.page <= 1;
  if (nextButton) nextButton.disabled = state.gallery.page >= totalPages;
};

const hydrateGalleryLikeCounts = async (videos) => {
  await Promise.all(
    videos.map(async (video) => {
      const target = queryAll('[data-like-count]').find(
        (node) => node.dataset.likeCount === video.id
      );
      if (!target) return;
      target.textContent = String(await fetchLikeCount('video', video.id));
    })
  );
};

const renderVideoDetail = () => {
  const params = new URLSearchParams(window.location.search);
  const id = params.get('id');
  const video = state.videos.find((entry) => entry.id === id);
  const container = query('#video-detail');
  if (!container) return;

  if (!video) {
    container.innerHTML = `<section class="empty-state">Video not found.</section>`;
    return;
  }

  container.innerHTML = `
    <article class="detail-card">
      <div class="detail-player">${createVideoMarkup(video)}</div>
    </article>
    <aside class="detail-card">
      <div class="detail-copy">
        <p class="eyebrow">${escapeHtml(video.category || 'Video')}</p>
        <h1>${escapeHtml(video.title)}</h1>
        <div class="rich-content">${video.description || escapeHtml(video.excerpt || '')}</div>
        <div class="meta-row">
          <span class="meta-chip">${escapeHtml(video.publisher || 'QDN Video')}</span>
          <span class="meta-chip">${escapeHtml(video.visibility || 'Public')}</span>
        </div>
        <div class="embed-actions">
          <button class="button button-primary" data-action-modal="video" data-id="${escapeHtml(video.id)}">Quick Actions</button>
          ${state.isOwner ? `<button class="button button-secondary" data-edit-video="${escapeHtml(video.id)}">Edit Video Post</button>` : ''}
          <a class="button button-secondary" href="./gallery.html">Back to Gallery</a>
        </div>
      </div>
    </aside>
  `;
};

const parseVideoResource = (value = '') => {
  const input = String(value).trim();
  if (!input) return null;

  const qdnMatch = input.match(/qortal:\/\/VIDEO\/([^"'<>\s]+)\/([^"'<>\s]+)/i);
  if (qdnMatch) {
    return {
      service: VIDEO_SERVICE,
      name: decodePathPart(qdnMatch[1]),
      identifier: decodePathPart(qdnMatch[2]),
    };
  }

  const qTubeMatch = input.match(
    /qortal:\/\/APP\/Q-Tube\/video\/([^"'<>\s]+)\/([^"'<>\s]+)/i
  );
  if (qTubeMatch) {
    return {
      service: VIDEO_SERVICE,
      name: decodePathPart(qTubeMatch[1]),
      identifier: decodePathPart(qTubeMatch[2]).replace(/_metadata$/, ''),
    };
  }

  const arbitraryMatch = input.match(
    /\/arbitrary\/VIDEO\/([^/"'<>\s]+)\/([^/"'<>\s]+)/i
  );
  if (arbitraryMatch) {
    return {
      service: VIDEO_SERVICE,
      name: decodePathPart(arbitraryMatch[1]),
      identifier: decodePathPart(arbitraryMatch[2]),
    };
  }

  return null;
};

function buildQdnPath(resource) {
  if (!resource?.name || !resource?.identifier) return '';
  return `/arbitrary/${encodeURIComponent(resource.service || VIDEO_SERVICE)}/${encodeURIComponent(resource.name)}/${encodeURIComponent(resource.identifier)}`;
}

const buildChatLink = (video) => {
  const resource = video.qdnVideo || parseVideoResource(video.sourceUrl);
  if (!resource) return '';
  const fileName = `${resource.identifier}.mp4`;
  const params = {
    name: resource.name,
    identifier: resource.identifier,
    service: resource.service || VIDEO_SERVICE,
    mimeType: 'video/mp4',
    fileName,
  };
  const query = Object.entries(params)
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
    .join('&');
  return `qortal://use-embed/VIDEO?${query}`;
};

const publishDocument = async ({ identifier, payload, title, description }) => {
  if (!state.currentUser.name) {
    throw new Error('A Qortal name is required before publishing.');
  }

  await requestQortal({
    action: 'PUBLISH_QDN_RESOURCE',
    name: state.currentUser.name,
    service: DOCUMENT_SERVICE,
    identifier,
    data64: encodeObjectToBase64(payload),
    encoding: 'base64',
    title: toQdnText(title || 'VideoBox Bridge entry', MAX_QDN_TITLE_LENGTH),
    description: toQdnText(description || '', MAX_QDN_DESCRIPTION_LENGTH),
  });
};

const publishBlogPost = async (form, existing = null) => {
  const timestamp = Date.now();
  const identifier =
    existing?.identifier || buildIdentifier(BLOG_PREFIX, form.title);
  let thumbnailUrl = existing?.thumbnailUrl || '';

  if (form.thumbnailFile) {
    const thumbnailIdentifier = withIdentifierSuffix(identifier, '_tn');
    await requestQortal({
      action: 'PUBLISH_QDN_RESOURCE',
      name: state.currentUser.name,
      service: THUMBNAIL_SERVICE,
      identifier: thumbnailIdentifier,
      title: toQdnText(`${form.title} thumbnail`, MAX_QDN_TITLE_LENGTH),
      description: toQdnText(`Thumbnail for ${form.title}`, MAX_QDN_DESCRIPTION_LENGTH),
      filename: form.thumbnailFile.name,
      file: form.thumbnailFile,
    });
    thumbnailUrl = `/arbitrary/${THUMBNAIL_SERVICE}/${encodeURIComponent(state.currentUser.name)}/${encodeURIComponent(thumbnailIdentifier)}`;
  }

  const payload = {
    id: identifier,
    identifier,
    title: form.title,
    tagline: form.tagline,
    summary: form.summary || toSummary(form.contentHtml),
    contentHtml: form.contentHtml,
    thumbnailUrl,
    attachments: JSON.parse(form.attachmentsJson || '[]'),
    authorName: state.currentUser.name,
    authorAddress: state.currentUser.address,
    created: existing?.created || timestamp,
    updated: timestamp,
  };

  await publishDocument({
    identifier,
    payload,
    title: payload.title,
    description: payload.summary,
  });
};

const publishVideoPost = async (form, existing = null) => {
  const timestamp = Date.now();
  const identifier =
    existing?.identifier || buildIdentifier(VIDEO_POST_PREFIX, form.title);
  let qdnVideo = parseVideoResource(form.videoLink);
  let qdnPath = qdnVideo ? buildQdnPath(qdnVideo) : form.videoLink;
  let thumbnailUrl = existing?.thumbnailUrl || '';

  if (form.thumbnailFile) {
    const thumbnailIdentifier = withIdentifierSuffix(identifier, '_tn');
    await requestQortal({
      action: 'PUBLISH_QDN_RESOURCE',
      name: state.currentUser.name,
      service: THUMBNAIL_SERVICE,
      identifier: thumbnailIdentifier,
      title: toQdnText(`${form.title} thumbnail`, MAX_QDN_TITLE_LENGTH),
      description: toQdnText(`Thumbnail for ${form.title}`, MAX_QDN_DESCRIPTION_LENGTH),
      filename: form.thumbnailFile.name,
      file: form.thumbnailFile,
    });
    thumbnailUrl = `/arbitrary/${THUMBNAIL_SERVICE}/${encodeURIComponent(state.currentUser.name)}/${encodeURIComponent(thumbnailIdentifier)}`;
  }

  if (form.videoFile) {
    const videoIdentifier = identifier;
    await requestQortal({
      action: 'PUBLISH_QDN_RESOURCE',
      name: state.currentUser.name,
      service: VIDEO_SERVICE,
      identifier: videoIdentifier,
      title: toQdnText(form.title, MAX_QDN_TITLE_LENGTH),
      description: toQdnText(toPlainText(form.description) || 'Uploaded video', MAX_QDN_DESCRIPTION_LENGTH),
      filename: form.videoFile.name,
      file: form.videoFile,
    });
    qdnVideo = {
      service: VIDEO_SERVICE,
      name: state.currentUser.name,
      identifier: videoIdentifier,
      filename: form.videoFile.name,
    };
    qdnPath = buildQdnPath(qdnVideo);
  }

  const payload = {
    id: identifier,
    identifier,
    title: form.title,
    category: form.category,
    excerpt: form.excerpt || toSummary(form.description),
    description: form.description,
    descriptionText: toPlainText(form.description),
    thumbnailUrl,
    sourceUrl: form.videoLink,
    qdnVideo,
    qdnPath,
    performer: form.performer || '',
    playlist: form.newPlaylist || form.playlist || '',
    publishedDate: form.publishedDate || existing?.publishedDate || timestamp,
    sourceType: form.sourceType || 'bridge',
    publisher: state.currentUser.name,
    visibility: 'Public',
    authorName: state.currentUser.name,
    authorAddress: state.currentUser.address,
    created: existing?.created || timestamp,
    updated: timestamp,
  };

  await publishDocument({
    identifier,
    payload,
    title: payload.title,
    description: payload.excerpt,
  });
};

const getEntityById = (type, id) =>
  (type === 'video' ? state.videos : state.posts).find(
    (entry) => entry.id === id
  );

const getEntityKey = (type, id) =>
  `${type}_${sanitizeIdentifierSegment(id).slice(0, 30)}`;

const fetchComments = async (type, id) => {
  const entityKey = getEntityKey(type, id);
  const summaries = await fetchResourcePage(`${COMMENT_PREFIX}${entityKey}_`);
  if (!Array.isArray(summaries)) return [];
  const comments = await Promise.all(
    summaries.map(async (summary) => {
      try {
        return await fetchDocumentResource(summary);
      } catch {
        return null;
      }
    })
  );
  return comments
    .filter(Boolean)
    .sort((a, b) => (a.created || 0) - (b.created || 0));
};

const publishComment = async ({ type, id, messageHtml, existing = null }) => {
  const entity = getEntityById(type, id);
  const entityKey = getEntityKey(type, id);
  const identifier =
    existing?.identifier || `${COMMENT_PREFIX}${entityKey}_${createShortId()}`;
  const payload = {
    id: identifier,
    identifier,
    entityType: type,
    entityId: id,
    authorName: state.currentUser.name,
    authorAddress: state.currentUser.address,
    messageHtml,
    messageText: toPlainText(messageHtml),
    created: existing?.created || Date.now(),
    updated: Date.now(),
  };

  await publishDocument({
    identifier,
    payload,
    title: `Comment on ${entity?.title || type}`,
    description: payload.messageText,
  });
};

const fetchLikeCount = async (type, id) => {
  const page = await fetchResourcePage(
    `${LIKE_PREFIX}${getEntityKey(type, id)}_`
  );
  return Array.isArray(page) ? page.length : 0;
};

const publishLike = async (type, id) => {
  const entity = getEntityById(type, id);
  const authorKey = sanitizeIdentifierSegment(
    state.currentUser.address || state.currentUser.name
  ).slice(0, 18);
  const identifier = `${LIKE_PREFIX}${getEntityKey(type, id)}_${authorKey}`;
  const payload = {
    id: identifier,
    identifier,
    entityType: type,
    entityId: id,
    authorName: state.currentUser.name,
    authorAddress: state.currentUser.address,
    created: Date.now(),
  };

  await publishDocument({
    identifier,
    payload,
    title: `Like on ${entity?.title || type}`,
    description: 'Like',
  });
};

const openModal = (content) => {
  closeModal();
  document.body.insertAdjacentHTML(
    'beforeend',
    `<div class="modal-backdrop" data-close-modal>
      <section class="modal-panel" role="dialog" aria-modal="true">
        <button class="modal-close" data-close-modal>Close</button>
        ${content}
      </section>
    </div>`
  );
};

const closeModal = () => query('.modal-backdrop')?.remove();

const ownerToolbar = () => {
  const target = query('#owner-toolbar');
  if (!target) return;
  target.innerHTML = state.isOwner
    ? `<button class="button button-primary" data-open-blog-form>New Blog Post</button>
       <button class="button button-secondary" data-open-video-form>New Video Post</button>`
    : '';
};

const richTextField = ({ name, label, value = '', rows = 7, required = false }) => `
  <label class="rich-label">${label}
    <input type="hidden" name="${escapeHtml(name)}" value="${escapeHtml(value)}" ${required ? 'required' : ''} />
    <div class="rich-toolbar" data-rich-toolbar>
      <button type="button" data-rich-command="bold">B</button>
      <button type="button" data-rich-command="italic">I</button>
      <button type="button" data-rich-command="underline">U</button>
      <button type="button" data-rich-command="insertUnorderedList">List</button>
      <button type="button" data-rich-command="formatBlock" data-rich-value="blockquote">Quote</button>
      <button type="button" data-rich-link>Link</button>
      <button type="button" data-rich-clear>Clear</button>
    </div>
    <div class="rich-editor" contenteditable="true" data-rich-editor data-rich-name="${escapeHtml(name)}" style="min-height:${Math.max(120, rows * 24)}px">${value || ''}</div>
  </label>
`;

const discussionComposerField = ({ name, value = '', placeholder = '' }) => `
  <label class="composer-label">Post content</label>
  <input type="hidden" name="${escapeHtml(name)}" value="${escapeHtml(value)}" />
  <input type="hidden" name="attachmentsJson" value="[]" />
  <div class="discussion-composer" data-discussion-composer>
    <div class="composer-toolbar">
      <button type="button" data-insert-snippet="<h2>Heading</h2>">H2</button>
      <button type="button" data-insert-snippet="<h3>Heading</h3>">H3</button>
      <button type="button" data-insert-snippet="<strong>Bold text</strong>">Bold</button>
      <button type="button" data-insert-snippet="<em>Italic text</em>">Italic</button>
      <button type="button" data-insert-snippet="<u>Underlined text</u>">Underline</button>
      <button type="button" data-insert-snippet="<blockquote>Quote</blockquote>">Quote</button>
      <button type="button" data-insert-snippet="<code>inline code</code>">Inline Code</button>
      <button type="button" data-insert-snippet="<pre><code>code block</code></pre>">Code Block</button>
      <button type="button" data-insert-snippet="<ul><li>List item</li></ul>">Bullet List</button>
      <button type="button" data-insert-snippet="<ol><li>List item</li></ol>">Numbered List</button>
      <button type="button" data-discussion-link>Link</button>
    </div>
    <div class="composer-toolbar secondary">
      <button type="button" data-insert-snippet="<span style=&quot;color:#2563EB;&quot;>Blue text</span>">Blue</button>
      <button type="button" data-insert-snippet="<span style=&quot;color:#16A34A;&quot;>Green text</span>">Green</button>
      <button type="button" data-insert-snippet="<span style=&quot;color:#DC2626;&quot;>Red text</span>">Red</button>
      <button type="button" data-discussion-image>Add Image</button>
      <button type="button" data-discussion-attachment>Add Attachment</button>
      <input class="hidden-input" type="file" accept="image/jpeg,image/png,image/webp,image/gif" data-discussion-image-input />
      <input class="hidden-input" type="file" multiple data-discussion-attachment-input />
    </div>
    <p class="composer-help">Image limits are checked before insert. Attachments are listed in metadata for this post.</p>
    <textarea data-discussion-editor rows="12" placeholder="${escapeHtml(placeholder)}">${escapeHtml(value)}</textarea>
    <div class="composer-attachments" data-discussion-attachments hidden></div>
    <p class="composer-help">Supported content: headings, bold, italic, underline, quote, code, lists, colors, images, links and attachments.</p>
  </div>
`;

const syncRichTextEditors = (root = document) => {
  root.querySelectorAll('[data-rich-editor]').forEach((editor) => {
    const input = root.querySelector(`input[name="${editor.dataset.richName}"]`);
    if (input) input.value = editor.innerHTML.trim();
  });
};

const initRichTextEditors = (root = document) => {
  root.querySelectorAll('[data-rich-editor]').forEach((editor) => {
    editor.addEventListener('input', () => syncRichTextEditors(root));
    editor.addEventListener('paste', (event) => {
      event.preventDefault();
      const text = event.clipboardData?.getData('text/plain') || '';
      document.execCommand('insertText', false, text);
      syncRichTextEditors(root);
    });
  });
};

const insertIntoTextarea = (textarea, snippet) => {
  const start = textarea.selectionStart;
  const end = textarea.selectionEnd;
  textarea.value = `${textarea.value.slice(0, start)}${snippet}${textarea.value.slice(end)}`;
  const cursor = start + snippet.length;
  textarea.focus();
  textarea.setSelectionRange(cursor, cursor);
  textarea.dispatchEvent(new Event('input', { bubbles: true }));
};

const syncDiscussionComposer = (root = document) => {
  root.querySelectorAll('[data-discussion-composer]').forEach((composer) => {
    const textarea = composer.querySelector('[data-discussion-editor]');
    const input = root.querySelector('input[name="contentHtml"]');
    if (textarea && input) input.value = textarea.value.trim();
  });
};

const initDiscussionComposer = (root = document) => {
  root.querySelectorAll('[data-discussion-composer]').forEach((composer) => {
    const textarea = composer.querySelector('[data-discussion-editor]');
    const imageInput = composer.querySelector('[data-discussion-image-input]');
    const attachmentInput = composer.querySelector('[data-discussion-attachment-input]');
    const attachmentList = composer.querySelector('[data-discussion-attachments]');
    const attachmentsInput = root.querySelector('input[name="attachmentsJson"]');
    const attachments = [];

    textarea?.addEventListener('input', () => syncDiscussionComposer(root));
    imageInput?.addEventListener('change', async (event) => {
      const file = event.target.files?.[0];
      event.target.value = '';
      if (!file || !textarea) return;
      if (!file.type.startsWith('image/')) return;
      if (file.size > 2 * 1024 * 1024) {
        window.alert('Image is too large. Maximum allowed size is 2 MB.');
        return;
      }
      const dataUrl = await fileToDataUrl(file);
      insertIntoTextarea(
        textarea,
        `<figure><img src="${dataUrl}" alt="${escapeHtml(file.name)}" /><figcaption>${escapeHtml(file.name)}</figcaption></figure>`
      );
    });
    attachmentInput?.addEventListener('change', (event) => {
      const files = Array.from(event.target.files || []);
      event.target.value = '';
      files.forEach((file) => {
        attachments.push({
          filename: file.name,
          mimeType: file.type || 'application/octet-stream',
          size: file.size,
        });
      });
      if (attachmentsInput) attachmentsInput.value = JSON.stringify(attachments);
      if (attachmentList) {
        attachmentList.hidden = attachments.length === 0;
        attachmentList.innerHTML = attachments
          .map(
            (attachment) =>
              `<div class="attachment-chip">${escapeHtml(attachment.filename)} <span>${escapeHtml(attachment.mimeType)} · ${Math.round(attachment.size / 1024)} KB</span></div>`
          )
          .join('');
      }
    });
  });
};

const getWebsitePlaylists = () =>
  [...new Set(state.videos.map((video) => video.playlist).filter(Boolean))].sort(
    (a, b) => a.localeCompare(b)
  );

const initVideoSourceTabs = (form) => {
  const input = form.querySelector('input[name="sourceType"]');
  const buttons = Array.from(form.querySelectorAll('[data-video-source]'));
  const linkSection = form.querySelector('[data-video-section="link"]');
  const uploadSection = form.querySelector('[data-video-section="upload"]');

  const setSourceType = (sourceType) => {
    input.value = sourceType;
    buttons.forEach((button) => {
      button.classList.toggle('active-source', button.dataset.videoSource === sourceType);
    });
    if (linkSection) linkSection.hidden = sourceType === 'upload';
    if (uploadSection) uploadSection.hidden = sourceType !== 'upload';
  };

  buttons.forEach((button) => {
    button.addEventListener('click', () => setSourceType(button.dataset.videoSource));
  });
  setSourceType(input.value || 'bridge');
};

const openBlogForm = (existing = null) => {
  openModal(`
    <h2>${existing ? 'Edit Blog Post' : 'New Blog Post'}</h2>
    <form class="modal-form" id="blog-form">
      <div class="modal-grid">
        <label>Title<input name="title" required value="${escapeHtml(existing?.title || '')}" /></label>
        <label>Tagline<input name="tagline" value="${escapeHtml(existing?.tagline || 'Blog')}" /></label>
      </div>
      <label>Thumbnail image<input name="thumbnailFile" type="file" accept="image/*" /></label>
      <label>Summary<textarea name="summary" rows="3">${escapeHtml(existing?.summary || '')}</textarea></label>
      ${discussionComposerField({
        name: 'contentHtml',
        value: existing?.contentHtml || '',
        placeholder: 'Write the post content...',
      })}
      <div class="modal-actions">
        <button class="button button-primary" type="submit">Publish Post</button>
      </div>
    </form>
  `);

  const form = query('#blog-form');
  initDiscussionComposer(form);
  form.onsubmit = async (event) => {
    event.preventDefault();
    syncDiscussionComposer(event.currentTarget);
    const formData = new FormData(event.currentTarget);
    await publishBlogPost(
      {
        ...Object.fromEntries(formData.entries()),
        thumbnailFile:
          event.currentTarget.elements.thumbnailFile.files[0] || null,
      },
      existing
    );
    closeModal();
    await refreshContent();
  };
};

const openVideoForm = (existing = null) => {
  const playlists = getWebsitePlaylists();
  openModal(`
    <h2>${existing ? 'Edit Video Post' : 'New Video Post'}</h2>
    <form class="modal-form" id="video-form">
      <input type="hidden" name="sourceType" value="${escapeHtml(existing?.sourceType || 'bridge')}" />
      <div class="source-tabs">
        <button type="button" data-video-source="qtube">Q-Tube link</button>
        <button type="button" data-video-source="bridge">Qortal Video Bridge</button>
        <button type="button" data-video-source="upload">Upload file</button>
      </div>
      <p class="field-hint">Upload publishes a VIDEO resource. Q-Tube and Bridge links reuse an existing QDN video resource.</p>
      <div data-video-section="link">
        <label>Video link<input name="videoLink" value="${escapeHtml(existing?.sourceUrl || existing?.qdnPath || '')}" placeholder="qortal://VIDEO/Qortal-Video-Bridge/qvb-example" /></label>
      </div>
      <div data-video-section="upload" hidden>
        <label>Video file<input name="videoFile" type="file" accept="video/*" /></label>
      </div>
      <div class="modal-grid">
        <label>Thumbnail image<input name="thumbnailFile" type="file" accept="image/*" /></label>
        <label>Published date<input name="publishedDate" type="date" value="${escapeHtml(existing?.publishedDate ? String(existing.publishedDate).slice(0, 10) : '')}" /></label>
      </div>
      <div class="modal-grid">
        <label>Title<input name="title" required value="${escapeHtml(existing?.title || '')}" /></label>
        <label>Performer<input name="performer" value="${escapeHtml(existing?.performer || '')}" placeholder="Performer or creator" /></label>
      </div>
      <div class="modal-grid">
        <label>Playlist<select name="playlist">
          <option value="">No playlist</option>
          ${playlists.map((playlist) => `<option value="${escapeHtml(playlist)}" ${playlist === existing?.playlist ? 'selected' : ''}>${escapeHtml(playlist)}</option>`).join('')}
        </select></label>
        <label>New playlist<input name="newPlaylist" placeholder="Create a playlist" /></label>
      </div>
      <label>Category<input name="category" value="${escapeHtml(existing?.category || 'Video')}" /></label>
      <label>Summary<textarea name="excerpt" rows="3">${escapeHtml(existing?.excerpt || '')}</textarea></label>
      ${richTextField({
        name: 'description',
        label: 'Description',
        value: existing?.description || '',
        rows: 7,
      })}
      <div class="modal-actions">
        <button class="button button-primary" type="submit">Publish Video Post</button>
      </div>
    </form>
  `);

  const form = query('#video-form');
  initRichTextEditors(form);
  initVideoSourceTabs(form);
  form.onsubmit = async (event) => {
    event.preventDefault();
    syncRichTextEditors(event.currentTarget);
    const formData = new FormData(event.currentTarget);
    await publishVideoPost(
      {
        ...Object.fromEntries(formData.entries()),
        videoFile: event.currentTarget.elements.videoFile.files[0] || null,
        thumbnailFile:
          event.currentTarget.elements.thumbnailFile.files[0] || null,
      },
      existing
    );
    closeModal();
    await refreshContent();
  };
};

const openActionModal = async (type, id) => {
  const entity = getEntityById(type, id);
  if (!entity) return;
  const likeCount = await fetchLikeCount(type, id);
  const shareLink = getShareLink(type, id);
  const chatLink = type === 'video' ? buildChatLink(entity) : '';

  openModal(`
    <h2>${escapeHtml(entity.title)}</h2>
    <p class="meta-muted">${type === 'video' ? 'Video actions' : 'Blog actions'}</p>
    <div class="quick-actions">
      <button class="button button-primary" data-like="${type}" data-id="${escapeHtml(id)}">Like (${likeCount})</button>
      <button class="button button-secondary" data-comments="${type}" data-id="${escapeHtml(id)}">Add Comment</button>
      <button class="button button-secondary" data-copy="${escapeHtml(shareLink)}">Share Link</button>
      <button class="button button-secondary" data-tip-owner>Send Tips</button>
      ${chatLink ? `<button class="button button-secondary" data-copy="${escapeHtml(chatLink)}">Copy CHAT Embed</button>` : ''}
    </div>
  `);
};

const openCommentsModal = async (type, id) => {
  const entity = getEntityById(type, id);
  const comments = await fetchComments(type, id);
  openModal(`
    <h2>Comments</h2>
    <p class="meta-muted">${escapeHtml(entity?.title || '')}</p>
    <div class="comments-list">
      ${
        comments.length
          ? comments
              .map(
                (comment) => `
                  <article class="comment-card">
                    <strong>${escapeHtml(comment.authorName || 'Unknown')}</strong>
                    <div class="rich-content">${comment.messageHtml || escapeHtml(comment.messageText || '')}</div>
                    ${
                      comment.authorAddress === state.currentUser.address
                        ? `<button class="button button-secondary" data-edit-comment="${escapeHtml(comment.identifier)}" data-type="${type}" data-id="${escapeHtml(id)}">Edit</button>`
                        : ''
                    }
                  </article>`
              )
              .join('')
          : '<p class="meta-muted">No comments yet.</p>'
      }
    </div>
    <form class="modal-form" id="comment-form">
      ${richTextField({
        name: 'messageHtml',
        label: 'Add comment',
        rows: 5,
        required: true,
      })}
      <div class="modal-actions">
        <button class="button button-primary" type="submit">Publish Comment</button>
      </div>
    </form>
  `);

  const form = query('#comment-form');
  initRichTextEditors(form);
  form.onsubmit = async (event) => {
    event.preventDefault();
    syncRichTextEditors(event.currentTarget);
    const formData = new FormData(event.currentTarget);
    await publishComment({
      type,
      id,
      messageHtml: formData.get('messageHtml'),
    });
    await openCommentsModal(type, id);
  };
};

const openEditCommentModal = async (type, id, commentIdentifier) => {
  const comments = await fetchComments(type, id);
  const comment = comments.find(
    (entry) => entry.identifier === commentIdentifier
  );

  if (!comment || comment.authorAddress !== state.currentUser.address) {
    return;
  }

  openModal(`
    <h2>Edit Comment</h2>
    <form class="modal-form" id="edit-comment-form">
      ${richTextField({
        name: 'messageHtml',
        label: 'Comment',
        value: comment.messageHtml || escapeHtml(comment.messageText || ''),
        rows: 6,
        required: true,
      })}
      <div class="modal-actions">
        <button class="button button-primary" type="submit">Save Comment</button>
        <button class="button button-secondary" type="button" data-comments="${type}" data-id="${escapeHtml(id)}">Back to Comments</button>
      </div>
    </form>
  `);

  const form = query('#edit-comment-form');
  initRichTextEditors(form);
  form.onsubmit = async (event) => {
    event.preventDefault();
    syncRichTextEditors(event.currentTarget);
    const formData = new FormData(event.currentTarget);
    await publishComment({
      type,
      id,
      messageHtml: formData.get('messageHtml'),
      existing: comment,
    });
    await openCommentsModal(type, id);
  };
};

const sendOwnerTip = async (amount) => {
  const parsedAmount = Number(amount);
  if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
    throw new Error('Enter a QORT amount greater than 0.');
  }

  await requestQortal({
    action: 'SEND_COIN',
    coin: 'QORT',
    recipient: SITE_OWNER_ADDRESS,
    amount: parsedAmount,
  });
  return true;
};

const openTipModal = () => {
  openModal(`
    <h2>Send Tips</h2>
    <p class="meta-muted">Send QORT support directly to the project owner wallet.</p>
    <form class="modal-form" id="tip-form">
      <label>QORT amount<input name="amount" type="number" min="0.00000001" step="0.00000001" required placeholder="1.00000000" /></label>
      <div class="modal-actions">
        <button class="button button-primary" type="submit">Send Tip</button>
        <button class="button button-secondary" type="button" data-close-modal>Cancel</button>
      </div>
    </form>
  `);

  const form = query('#tip-form');
  form.onsubmit = async (event) => {
    event.preventDefault();
    const submitButton = event.currentTarget.querySelector('button[type="submit"]');
    const formData = new FormData(event.currentTarget);

    try {
      if (submitButton) {
        submitButton.disabled = true;
        submitButton.textContent = 'Waiting for Qortal...';
      }
      await sendOwnerTip(formData.get('amount'));
      closeModal();
      showFeedback('Tip request sent. Confirm it in Qortal.', 'success');
    } catch (error) {
      showFeedback(
        error instanceof Error ? error.message : 'Tip request failed.',
        'error'
      );
    } finally {
      if (submitButton) {
        submitButton.disabled = false;
        submitButton.textContent = 'Send Tip';
      }
    }
  };
};

const bindGlobalActions = () => {
  document.addEventListener('click', async (event) => {
    const clickedElement = event.target;
    if (
      clickedElement instanceof HTMLElement &&
      clickedElement.matches('[data-close-modal]')
    ) {
      closeModal();
      return;
    }

    const target = clickedElement instanceof HTMLElement
      ? clickedElement.closest('button, a')
      : null;
    if (!target) return;

    if (target.dataset.insertSnippet) {
      event.preventDefault();
      const textarea = target
        .closest('[data-discussion-composer]')
        ?.querySelector('[data-discussion-editor]');
      if (textarea) insertIntoTextarea(textarea, target.dataset.insertSnippet);
      return;
    }
    if (target.matches('[data-discussion-link]')) {
      event.preventDefault();
      const textarea = target
        .closest('[data-discussion-composer]')
        ?.querySelector('[data-discussion-editor]');
      const url = prompt('Paste link URL');
      const label = prompt('Link text') || url;
      if (textarea && url) {
        insertIntoTextarea(
          textarea,
          `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(label)}</a>`
        );
      }
      return;
    }
    if (target.matches('[data-discussion-image]')) {
      event.preventDefault();
      target
        .closest('[data-discussion-composer]')
        ?.querySelector('[data-discussion-image-input]')
        ?.click();
      return;
    }
    if (target.matches('[data-discussion-attachment]')) {
      event.preventDefault();
      target
        .closest('[data-discussion-composer]')
        ?.querySelector('[data-discussion-attachment-input]')
        ?.click();
      return;
    }

    if (target.dataset.richCommand) {
      event.preventDefault();
      const panel = target.closest('.modal-panel');
      const editor = target.closest('.rich-label')?.querySelector('[data-rich-editor]');
      editor?.focus();
      document.execCommand(
        target.dataset.richCommand,
        false,
        target.dataset.richValue || null
      );
      syncRichTextEditors(panel || document);
      return;
    }
    if (target.matches('[data-rich-link]')) {
      event.preventDefault();
      const panel = target.closest('.modal-panel');
      const editor = target.closest('.rich-label')?.querySelector('[data-rich-editor]');
      const url = prompt('Paste link URL');
      if (url) {
        editor?.focus();
        document.execCommand('createLink', false, url);
        syncRichTextEditors(panel || document);
      }
      return;
    }
    if (target.matches('[data-rich-clear]')) {
      event.preventDefault();
      const panel = target.closest('.modal-panel');
      const editor = target.closest('.rich-label')?.querySelector('[data-rich-editor]');
      editor?.focus();
      document.execCommand('removeFormat', false, null);
      syncRichTextEditors(panel || document);
      return;
    }
    if (target.matches('[data-open-blog-form]')) openBlogForm();
    if (target.matches('[data-open-video-form]')) openVideoForm();
    if (target.dataset.editBlog)
      openBlogForm(getEntityById('blog', target.dataset.editBlog));
    if (target.dataset.editVideo)
      openVideoForm(getEntityById('video', target.dataset.editVideo));
    if (target.dataset.actionModal)
      await openActionModal(target.dataset.actionModal, target.dataset.id);
    if (target.dataset.comments)
      await openCommentsModal(target.dataset.comments, target.dataset.id);
    if (target.dataset.editComment) {
      await openEditCommentModal(
        target.dataset.type,
        target.dataset.id,
        target.dataset.editComment
      );
    }
    if (target.dataset.like) {
      await publishLike(target.dataset.like, target.dataset.id);
      await openActionModal(target.dataset.like, target.dataset.id);
    }
    if (target.dataset.copy) {
      event.preventDefault();
      try {
        await copyToClipboard(target.dataset.copy);
        showFeedback('Link copied.', 'success');
      } catch (error) {
        showFeedback(
          error instanceof Error ? error.message : 'Could not copy link.',
          'error'
        );
      }
      return;
    }
    if (target.matches('[data-tip-owner]')) {
      event.preventDefault();
      openTipModal();
      return;
    }
  });

  query('#video-search')?.addEventListener('input', (event) => {
    state.gallery.searchQuery = event.target.value;
    state.gallery.page = 1;
    renderGallery();
  });
  query('#video-sort')?.addEventListener('change', (event) => {
    state.gallery.sortOrder = event.target.value;
    state.gallery.page = 1;
    renderGallery();
  });
  query('#video-playlist')?.addEventListener('change', (event) => {
    state.gallery.playlist = event.target.value;
    state.gallery.page = 1;
    renderGallery();
  });
  query('#video-prev-page')?.addEventListener('click', () => {
    state.gallery.page = Math.max(1, state.gallery.page - 1);
    renderGallery();
  });
  query('#video-next-page')?.addEventListener('click', () => {
    state.gallery.page += 1;
    renderGallery();
  });
};

const refreshContent = async () => {
  await loadContent();
  renderCurrentPage();
};

const renderCurrentPage = () => {
  ownerToolbar();
  const page = document.body.dataset.page;
  if (page === 'home') renderHome();
  if (page === 'blog') renderBlog();
  if (page === 'gallery') renderGallery();
  if (page === 'video') renderVideoDetail();
};

const initNav = () => {
  queryAll('[data-creator-link]').forEach((link) => {
    link.setAttribute('href', CREATOR_APP_LINK);
  });
};

const init = async () => {
  initNav();
  bindGlobalActions();
  state.currentUser = await getCurrentUserProfile();
  state.isOwner = state.currentUser.address === SITE_OWNER_ADDRESS;
  await refreshContent();
};

void init().catch((error) => {
  const target =
    query('#latest-posts') ||
    query('#blog-list') ||
    query('#gallery-grid') ||
    query('#video-detail');
  if (target) {
    target.innerHTML = `
      <section class="empty-state">
        <h2>Could not load website data</h2>
        <p>${escapeHtml(error instanceof Error ? error.message : 'Unknown error')}</p>
      </section>
    `;
  }
});
