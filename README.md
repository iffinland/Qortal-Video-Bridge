# Qortal Video Bridge

Local-first creator tool for importing YouTube videos into Qortal QDN.

The published q-app is only the frontend. Video downloading and transcoding run in a local
helper on the creator's computer. The helper downloads the source with `yt-dlp`, transcodes it
with `ffmpeg`, and hands the prepared file back to the q-app for QDN publishing.

The Qortal node itself may run on a VPS. The helper must not be installed on the VPS unless that
machine is also the creator workstation, because the q-app expects the helper on the same
computer as Qortal Hub at `http://127.0.0.1:3001`.

## Architecture

- `dist/` is the q-app frontend that is published as `APP/Qortal-Video-Bridge`.
- `server/index.ts` is the local helper. It listens on `http://127.0.0.1:3001`.
- The helper needs local access to `yt-dlp`, `ffmpeg`, and temporary disk space.
- A remote Qortal node can be used through an SSH tunnel. In the tested setup the node API was
  forwarded to local port `24991`.
- No domain, reverse proxy, or shared public helper is required.

## Tested environment

The current end-to-end workflow has been verified with:

- Node.js `24.18.0`
- npm `12.0.1`
- ffmpeg `7.1.5`
- yt-dlp `2026.08.30`
- Qortal Hub `3.0.3`

Node.js 22 or newer is required.

## Install

Install Node.js, `ffmpeg`, and `yt-dlp`, then install the project dependencies:

```bash
git clone git@github.com:iffinland/Qortal-Video-Bridge.git
cd Qortal-Video-Bridge
npm ci
```

npm 12 can block dependency install scripts by default. The required entries are allowlisted in
`package.json` under `allowScripts`.

Create the optional environment files:

```bash
cp .env.example .env
cp server/.env.example server/.env
```

The frontend uses `.env` at build time. The helper automatically loads `server/.env` when the file
exists.

## Run locally

Start the helper in one terminal:

```bash
npm run server
```

Verify it:

```bash
curl http://127.0.0.1:3001/health
```

The health response must show both `ytDlp.available` and `ffmpeg.available` as `true`.

For frontend development, start Vite in another terminal:

```bash
npm run dev
```

For normal creator use, build the frontend and open the published q-app instead:

```bash
npm run build
```

## Helper configuration

The main settings in `server/.env` are:

```bash
PORT=3001
FFMPEG_BIN=ffmpeg
YT_DLP_BIN=
ALLOWED_ORIGINS=
YT_DLP_COOKIES_FILE=
YT_DLP_COOKIES_FROM_BROWSER=
YT_DLP_JS_RUNTIMES=node
YT_DLP_REMOTE_COMPONENTS=
TRANSCODE_PROFILE=workflow-test
DEFAULT_TRANSCODE_PRESET=balanced
MAX_ACTIVE_JOBS=1
MAX_QUEUED_JOBS=2
MAX_PREPARED_DOWNLOADS=6
MAX_VIDEO_DURATION_SECONDS=7200
DOWNLOAD_TTL_MS=1800000
```

Use `YT_DLP_COOKIES_FILE` or `YT_DLP_COOKIES_FROM_BROWSER` when YouTube requires authentication.

## Encoding profiles

The output codecs depend on `TRANSCODE_PROFILE`:

- `workflow-test` is the current default. It produces H.264 video and AAC audio in MP4 for broad
  playback compatibility and faster testing.
- `qortal-final` produces AV1 video with Opus audio in MP4. It is slower and uses `libsvtav1` and
  `libopus` from ffmpeg.

Available quality presets are:

- `Small`: up to 960x540, lowest storage usage for long imports.
- `Balanced`: up to 1280x720, recommended default.
- `High Quality`: up to 1920x1080, larger output for premium releases.

All presets use `scaleDownOnly`, so smaller source videos are not upscaled.

## Connecting Qortal Hub to a remote node

The helper stays local, while the Qortal node may be remote. Forward the node API through SSH.
Replace the SSH user, host, and remote port with the real values:

```bash
ssh -N -L 24991:127.0.0.1:12391 user@example-vps
```

In Qortal Hub, add a custom node pointing to:

```text
http://localhost:24991
```

Prefer `localhost` over `127.0.0.1` for the Hub node URL. In the tested Chromium/Electron setup,
Hub requests to `127.0.0.1:24991` stalled while the same node responded immediately through
`localhost:24991`.

The helper URL remains local and unchanged:

```text
http://127.0.0.1:3001
```

## Creator workflow

1. Start the SSH tunnel to the Qortal node.
2. Start the local helper with `npm run server`.
3. Open `qortal://APP/Qortal-Video-Bridge` in Qortal Hub.
4. Confirm the helper health panel shows `yt-dlp` and `ffmpeg` as found.
5. Paste a YouTube URL and choose the source quality and transcode preset.
6. Wait for the helper to download and transcode the video.
7. Approve the Qortal permission request.
8. Wait for the VIDEO and JSON resources to reach QDN `READY` status.
9. Verify that the video appears in the library and plays in the Hub player.

Publishing is not complete immediately after the approval dialog. QDN resources may briefly show
`PUBLISHED`, `DOWNLOADING`, `DOWNLOADED`, or `BUILDING` before they become `READY`.

## Publishing the q-app

Build the frontend:

```bash
npm run build
```

Publish the resulting `dist/` directory as the Qortal `APP/Qortal-Video-Bridge` resource. The
currently published frontend bundle was verified against the build output during the live test.

Creating a new on-chain APP resource is only required when the frontend code changes. Changes to
the local helper or `README.md` do not require republishing the q-app.

## Helper service example

An optional systemd unit is included at:

```bash
server/videobox-helper.service.example
```

Creators can also run the helper manually with `npm run server`.
