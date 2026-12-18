/**
 * The helper's own page at http://127.0.0.1:3001/: shows, step by step,
 * whether the helper is ready and how to open the app in Qortal Hub.
 */

export const SETUP_PAGE_CSP =
  "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";

export const setupPageHtml = (appLink: string) => `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Qortal Video Bridge helper</title>
<style>
  :root { color-scheme: light dark; --ok: #2e7d32; --wait: #b26a00; --bad: #c62828; }
  body { font-family: system-ui, sans-serif; max-width: 760px; margin: 2rem auto; padding: 0 1rem; line-height: 1.5; }
  h1 { font-size: 1.6rem; margin-bottom: .25rem; }
  .sub { opacity: .75; margin-top: 0; }
  ol.steps { list-style: none; padding: 0; counter-reset: step; }
  ol.steps > li { counter-increment: step; border: 1px solid #8884; border-radius: 12px; padding: 1rem 1rem 1rem 3.5rem; margin: 1rem 0; position: relative; }
  ol.steps > li::before { content: counter(step); position: absolute; left: 1rem; top: 1rem; width: 1.8rem; height: 1.8rem; border-radius: 50%; display: grid; place-items: center; font-weight: 700; background: #8883; }
  ol.steps > li.done::before { content: "✓"; background: var(--ok); color: #fff; }
  h2 { font-size: 1.1rem; margin: 0 0 .25rem; }
  .tool { display: flex; gap: .75rem; align-items: center; margin: .4rem 0; flex-wrap: wrap; }
  .badge { font-size: .85rem; padding: .1rem .6rem; border-radius: 999px; color: #fff; }
  .ready { background: var(--ok); } .downloading, .checking { background: var(--wait); } .missing { background: var(--bad); }
  progress { width: 160px; }
  button { font: inherit; padding: .4rem 1rem; border-radius: 8px; border: 1px solid #8886; cursor: pointer; background: #8881; }
  button.primary { background: #1565c0; color: #fff; border-color: #1565c0; }
  code { background: #8882; padding: .1rem .35rem; border-radius: 4px; word-break: break-all; }
  .muted { opacity: .7; font-size: .9rem; }
  ul.origins { padding-left: 1.2rem; }
  ul.origins li { margin: .3rem 0; }
  .hidden { display: none; }
</style>
</head>
<body>
<h1>Qortal Video Bridge helper</h1>
<p class="sub">This small program prepares videos on this computer for Qortal. Keep this page open while it sets itself up; you can close it afterwards.</p>

<ol class="steps">
  <li id="step-helper" class="done">
    <h2>The helper is running</h2>
    <div>Version <span id="version">…</span>. It starts by itself when you log in.</div>
  </li>
  <li id="step-tools">
    <h2>Video tools</h2>
    <div class="muted">The helper downloads these once, checks them, and keeps yt-dlp up to date.</div>
    <div class="tool" id="tool-ytDlp"></div>
    <div class="tool" id="tool-ffmpeg"></div>
    <button id="retry" class="hidden">Try again</button>
  </li>
  <li id="step-app">
    <h2>Open the app in Qortal Hub</h2>
    <div>Start Qortal Hub, then open this link in Hub (paste it into Hub's address bar):</div>
    <p><code id="app-link">${appLink}</code> <button id="copy">Copy</button></p>
    <div class="muted">The app shows "Helper connected" when everything works. Then paste a video link there and publish.</div>
  </li>
</ol>

<section id="refused-box" class="hidden">
  <h2>Requests that were refused</h2>
  <p class="muted">The helper only answers Qortal Hub. If you use Hub with a Qortal node on another computer, allow that node here.</p>
  <ul class="origins" id="refused"></ul>
</section>
<section id="approved-box" class="hidden">
  <h2>Other nodes you allowed</h2>
  <ul class="origins" id="approved"></ul>
</section>
<script src="/setup.js"></script>
</body>
</html>
`;

export const SETUP_SCRIPT = `
const labels = { ytDlp: 'yt-dlp (downloads videos)', ffmpeg: 'ffmpeg (prepares videos)' };
const stateText = { ready: 'Ready', downloading: 'Downloading', checking: 'Checking', missing: 'Missing' };

const post = (path, body) => fetch(path, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body || {}),
});

const el = (tag, props, children) => {
  const node = document.createElement(tag);
  Object.assign(node, props || {});
  for (const child of children || []) node.append(child);
  return node;
};

const renderTool = (name, tool) => {
  const box = document.getElementById('tool-' + name);
  box.replaceChildren();
  box.append(el('strong', { textContent: labels[name] }));
  box.append(el('span', { className: 'badge ' + tool.state, textContent: stateText[tool.state] || tool.state }));
  if (tool.state === 'downloading') {
    box.append(el('progress', { max: 1, value: tool.progress || 0 }));
  }
  if (tool.version) box.append(el('span', { className: 'muted', textContent: tool.version }));
  if (tool.message) box.append(el('span', { className: 'muted', textContent: tool.message }));
};

const renderOrigins = (origins) => {
  const refused = document.getElementById('refused');
  refused.replaceChildren(...origins.refused.map((origin) => el('li', {}, [
    el('code', { textContent: origin }), ' ',
    el('button', { textContent: 'Allow', onclick: async () => { await post('/setup/origins', { origin, allow: true }); refresh(); } }),
  ])));
  document.getElementById('refused-box').classList.toggle('hidden', origins.refused.length === 0);
  const approved = document.getElementById('approved');
  approved.replaceChildren(...origins.approved.map((origin) => el('li', {}, [
    el('code', { textContent: origin }), ' ',
    el('button', { textContent: 'Remove', onclick: async () => { await post('/setup/origins', { origin, allow: false }); refresh(); } }),
  ])));
  document.getElementById('approved-box').classList.toggle('hidden', origins.approved.length === 0);
};

let timer = null;
const refresh = async () => {
  clearTimeout(timer);
  try {
    const status = await (await fetch('/setup/status')).json();
    document.getElementById('version').textContent = status.helperVersion;
    renderTool('ytDlp', status.tools.ytDlp);
    renderTool('ffmpeg', status.tools.ffmpeg);
    const ready = status.tools.ytDlp.state === 'ready' && status.tools.ffmpeg.state === 'ready';
    const missing = ['ytDlp', 'ffmpeg'].some((name) => status.tools[name].state === 'missing');
    document.getElementById('step-tools').classList.toggle('done', ready);
    document.getElementById('retry').classList.toggle('hidden', !missing);
    renderOrigins(status.origins);
    timer = setTimeout(refresh, ready ? 5000 : 1000);
  } catch {
    document.getElementById('step-helper').classList.remove('done');
    document.getElementById('version').textContent = 'not reachable — the helper stopped';
    timer = setTimeout(refresh, 3000);
  }
};

document.getElementById('retry').onclick = async () => { await post('/setup/tools/retry'); refresh(); };
document.getElementById('copy').onclick = async () => {
  await navigator.clipboard.writeText(document.getElementById('app-link').textContent);
  document.getElementById('copy').textContent = 'Copied';
};
refresh();
`;
