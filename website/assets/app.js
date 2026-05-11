const DATA_ROOT = './data';
const SITE_OWNER_ADDRESS = 'QRQcRdEGMhWkTemAfz5MM9DkxWAiDt8qUa';
const CREATOR_APP_LINK = 'qortal://APP/Qortal-Video-Bridge';
const BLOG_PREFIX = 'qvb_blog_';
const VIDEO_POST_PREFIX = 'qvb_video_';
const COMMENT_PREFIX = 'qvb_comment_';
const LIKE_PREFIX = 'qvb_like_';
const DOCUMENT_SERVICE = 'DOCUMENT';
const VIDEO_SERVICE = 'VIDEO';
const PAGE_SIZE = 5;

const state = {
  blogOffset: 0,
  currentUser: { address: '', name: '', names: [] },
  isOwner: false,
  posts: [],
  videos: [],
};

const query = (selector) => document.querySelector(selector);
const queryAll = (selector) => Array.from(document.querySelectorAll(selector));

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

const sanitizeIdentifierSegment = (value = '') =>
  String(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 36);

const createShortId = () => Math.random().toString(36).slice(2, 10);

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
  `${prefix}${sanitizeIdentifierSegment(title) || 'entry'}_${Date.now().toString(36)}_${createShortId()}`;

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
    thumbnailUrl: payload.thumbnailUrl || '',
    qdnPath: payload.qdnPath || buildQdnPath(payload.qdnVideo),
    qdnVideo: payload.qdnVideo || parseVideoResource(payload.sourceUrl) || null,
    sourceUrl: payload.sourceUrl || '',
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

  container.innerHTML = state.videos
    .map((video) => renderEntryCard(video, 'video'))
    .join('');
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
        <p>${escapeHtml(video.description || video.excerpt || '')}</p>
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
  const params = new URLSearchParams({
    name: resource.name,
    identifier: resource.identifier,
    service: resource.service || VIDEO_SERVICE,
    mimeType: 'video/mp4',
    fileName,
  });
  return `qortal://use-embed/VIDEO?${params.toString()}`;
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
    title: String(title || 'VideoBox Bridge entry').slice(0, 80),
    description: String(description || '').slice(0, 240),
  });
};

const publishBlogPost = async (form, existing = null) => {
  const timestamp = Date.now();
  const identifier =
    existing?.identifier || buildIdentifier(BLOG_PREFIX, form.title);
  const payload = {
    id: identifier,
    identifier,
    title: form.title,
    tagline: form.tagline,
    summary: form.summary || toSummary(form.contentHtml),
    contentHtml: form.contentHtml,
    thumbnailUrl: form.thumbnailUrl,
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

  if (form.videoFile) {
    const videoIdentifier = `${identifier}_asset`;
    await requestQortal({
      action: 'PUBLISH_QDN_RESOURCE',
      name: state.currentUser.name,
      service: VIDEO_SERVICE,
      identifier: videoIdentifier,
      title: form.title,
      description: form.description,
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
    thumbnailUrl: form.thumbnailUrl,
    sourceUrl: form.videoLink,
    qdnVideo,
    qdnPath,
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

const openBlogForm = (existing = null) => {
  openModal(`
    <h2>${existing ? 'Edit Blog Post' : 'New Blog Post'}</h2>
    <form class="modal-form" id="blog-form">
      <label>Title<input name="title" required value="${escapeHtml(existing?.title || '')}" /></label>
      <label>Tagline<input name="tagline" value="${escapeHtml(existing?.tagline || 'Blog')}" /></label>
      <label>Thumbnail URL<input name="thumbnailUrl" value="${escapeHtml(existing?.thumbnailUrl || '')}" /></label>
      <label>Summary<textarea name="summary" rows="3">${escapeHtml(existing?.summary || '')}</textarea></label>
      <label>Post content<textarea name="contentHtml" rows="10" required>${escapeHtml(existing?.contentHtml || '')}</textarea></label>
      <div class="modal-actions">
        <button class="button button-primary" type="submit">Publish Post</button>
      </div>
    </form>
  `);

  query('#blog-form').onsubmit = async (event) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    await publishBlogPost(Object.fromEntries(formData.entries()), existing);
    closeModal();
    await refreshContent();
  };
};

const openVideoForm = (existing = null) => {
  openModal(`
    <h2>${existing ? 'Edit Video Post' : 'New Video Post'}</h2>
    <form class="modal-form" id="video-form">
      <label>Title<input name="title" required value="${escapeHtml(existing?.title || '')}" /></label>
      <label>Category<input name="category" value="${escapeHtml(existing?.category || 'Video')}" /></label>
      <label>Thumbnail URL<input name="thumbnailUrl" value="${escapeHtml(existing?.thumbnailUrl || '')}" /></label>
      <label>QDN URI, Q-Tube share link, or direct path<input name="videoLink" value="${escapeHtml(existing?.sourceUrl || existing?.qdnPath || '')}" /></label>
      <label>Upload video from computer<input name="videoFile" type="file" accept="video/*" /></label>
      <label>Summary<textarea name="excerpt" rows="3">${escapeHtml(existing?.excerpt || '')}</textarea></label>
      <label>Description<textarea name="description" rows="7">${escapeHtml(existing?.description || '')}</textarea></label>
      <div class="modal-actions">
        <button class="button button-primary" type="submit">Publish Video Post</button>
      </div>
    </form>
  `);

  query('#video-form').onsubmit = async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    await publishVideoPost(
      {
        ...Object.fromEntries(formData.entries()),
        videoFile: form.elements.videoFile.files[0] || null,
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
  const shareLink =
    type === 'video' ? getVideoDetailPath(id) : getBlogDetailPath(id);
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
      <label>Add comment<textarea name="messageHtml" rows="5" required></textarea></label>
      <div class="modal-actions">
        <button class="button button-primary" type="submit">Publish Comment</button>
      </div>
    </form>
  `);

  query('#comment-form').onsubmit = async (event) => {
    event.preventDefault();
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
      <label>Comment<textarea name="messageHtml" rows="6" required>${escapeHtml(comment.messageHtml || comment.messageText || '')}</textarea></label>
      <div class="modal-actions">
        <button class="button button-primary" type="submit">Save Comment</button>
        <button class="button button-secondary" type="button" data-comments="${type}" data-id="${escapeHtml(id)}">Back to Comments</button>
      </div>
    </form>
  `);

  query('#edit-comment-form').onsubmit = async (event) => {
    event.preventDefault();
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

const sendOwnerTip = async () => {
  const amount = prompt('QORT amount to tip');
  if (!amount) return;
  await requestQortal({
    action: 'SEND_COIN',
    coin: 'QORT',
    recipient: SITE_OWNER_ADDRESS,
    amount,
  });
};

const bindGlobalActions = () => {
  document.addEventListener('click', async (event) => {
    const target = event.target.closest('button, a, [data-close-modal]');
    if (!target) return;

    if (target.matches('[data-close-modal]')) closeModal();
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
    if (target.dataset.copy)
      await navigator.clipboard.writeText(target.dataset.copy);
    if (target.matches('[data-tip-owner]')) await sendOwnerTip();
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
