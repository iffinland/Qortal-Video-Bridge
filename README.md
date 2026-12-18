# Qortal Video Bridge

Local-first creator tool for importing videos from YouTube and other video sites into Qortal QDN.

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
HOST=127.0.0.1
FFMPEG_BIN=ffmpeg
FFPROBE_BIN=
YT_DLP_BIN=
ALLOWED_ORIGINS=
YT_DLP_COOKIES_FILE=
YT_DLP_COOKIES_FROM_BROWSER=
YT_DLP_JS_RUNTIMES=node
YT_DLP_REMOTE_COMPONENTS=
DEFAULT_ENCODER=h264
DEFAULT_TRANSCODE_PRESET=balanced
MAX_ACTIVE_DOWNLOADS=2
MAX_ACTIVE_JOBS=1
MAX_PREPARED_DOWNLOADS=6
MAX_VIDEO_DURATION_SECONDS=7200
DOWNLOAD_TTL_MS=1800000
```

- `HOST` stays `127.0.0.1` so only this computer can use the helper.
- `MAX_ACTIVE_DOWNLOADS` is how many videos download at once; `MAX_ACTIVE_JOBS` is how many are
  converted at once. The next queued video downloads while the current one is converted or
  published.
- `MAX_PREPARED_DOWNLOADS` limits how many videos the helper holds on disk, finished or in work.

Use `YT_DLP_COOKIES_FILE` or `YT_DLP_COOKIES_FROM_BROWSER` when YouTube requires authentication.
These cookies are sent to YouTube only, never to other sites.

## Supported sites

QVB recognises YouTube, Rumble, Odysee, BitChute, PeerTube (any server), Vimeo, Dailymotion and
Substack links, and passes any other public video page to yt-dlp, which knows many more sites.
Tested on 2026-12-18: YouTube, Odysee, BitChute and PeerTube. Rumble served its pages without
video links to scripts that day, so Rumble may fail until it changes that.

Links to this computer or the home network (`localhost`, `127.0.0.1`, `192.168.x.x` and similar)
are refused, because any q-app open in Hub can call the helper.

Everything the site gives is kept in the video's metadata: title, full description, duration,
channel name and link, original publish date and time, tags, categories, chapters, license,
language and the original thumbnail address. A small copy of the thumbnail (at most 120 KB) is
stored inside the metadata, so it shows without contacting the source site.

## How a video is prepared

1. yt-dlp downloads a source no larger than the chosen quality, preferring the codecs QVB
   publishes, and writes the video details in the same run.
2. ffprobe checks the file. When the streams already fit, they are copied into a fast-start MP4
   without re-encoding, which takes about a second. When only the audio is wrong, only the audio is
   converted. Otherwise the video is converted.
3. The finished MP4 is handed to the q-app for QDN publishing. Files larger than the 2 GB QDN limit
   are converted at a lower bitrate so they fit.

Video formats (chosen in the q-app; `DEFAULT_ENCODER` sets the default):

- `h264` (default, "Fast"): H.264 video and AAC audio. Plays everywhere, and most YouTube videos
  need no conversion at all.
- `av1` ("Smaller files"): AV1 video and Opus audio with `libsvtav1` and `libopus`. Converting is
  much slower than the video's own length on most computers.

Quality presets set the largest frame size (the shorter side of the frame, so portrait videos work
too). Smaller sources are never upscaled.

- `Small`: up to 540p, lowest storage usage for long imports.
- `Balanced`: up to 720p, recommended default.
- `High Quality`: up to 1080p, larger output for premium releases.

## Q-Tube publishing (optional)

Tick "Also show it on Q-Tube right away" to publish the video so Q-Tube lists it too. The video is
uploaded once, under a Q-Tube identifier (`qtube_vid_<title>_<id>`), and both apps point to it:

- `VIDEO qtube_vid_…`: the MP4 file.
- `DOCUMENT qtube_vid_…_metadata`: the Q-Tube entry, with the title, the full description, a
  cover image, four preview frames, the category, the file size and the length.
- `JSON qvb-…`: the QVB library entry, as without Q-Tube.

That is one QDN resource more than a normal publish, so the fee is a little higher. Q-Tube has no
fields for the source link, channel, original date, license or tags, so QVB adds them as a footer
to the description. The Q-Tube category is taken from the source site's category when it is
"Automatic"; otherwise choose one. Before publishing, QVB checks that the same Q-Tube entry does not
exist yet.

## Helper API

- `GET /health`: tools found, limits, `apiVersion` (2).
- `POST /jobs`: start preparing a video; returns `{ jobId }`.
- `GET /jobs/:jobId`: phase (`queued`, `downloading`, `processing`, `ready`, `error`,
  `cancelled`), progress 0..1 and, when ready, the result.
- `DELETE /jobs/:jobId`: cancel a job.
- `POST /download`: API version 1, kept for older q-app builds; returns when the video is ready.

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
5. Paste one or more video links and choose the quality and video format. Tick "Also show it on
   Q-Tube right away" if the video should appear in Q-Tube too.
6. Wait for the helper to download and prepare the video.
7. Approve the Qortal permission request.
8. Wait for the VIDEO and JSON resources (and the Q-Tube DOCUMENT) to reach QDN `READY` status.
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
