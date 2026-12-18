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
- `server/index.ts` is the local helper. It listens on `http://127.0.0.1:3001` and serves its
  setup page there.
- The helper installs and updates `yt-dlp` itself, uses the computer's `ffmpeg` or installs one,
  and needs temporary disk space.
- A remote Qortal node can be used through an SSH tunnel. In the tested setup the node API was
  forwarded to local port `24991`.
- No domain, reverse proxy, or shared public helper is required.

## Install the helper

Creators install the helper once; it then starts by itself at every login.

1. Download the helper for your computer from the
   [latest release](https://github.com/iffinland/Qortal-Video-Bridge/releases/latest):
   - Windows: `QortalVideoBridge-Setup.exe`
   - Ubuntu, Debian, Linux Mint: `qortal-video-bridge_amd64.deb`
   - Other Linux: `Qortal-Video-Bridge-x86_64.AppImage` (allow it to run as a program, then
     double-click it), or `qortal-video-bridge-linux-x64.tar.gz` (unpack it and run
     `./install.sh`)
2. Open the downloaded file and install it. Windows may say "Windows protected your PC" because
   the installer is not signed with a paid certificate yet: click "More info", then "Run anyway".
3. The helper page opens in your browser at `http://127.0.0.1:3001`. The helper downloads yt-dlp
   (and ffmpeg on Windows) and checks them against their published checksums. Wait until every
   step shows a check mark.
4. Open `qortal://APP/Qortal-Video-Bridge` in Qortal Hub. The app finds the helper by itself.
5. Paste a video link and publish.

The app shows the same steps when it cannot find the helper. To start the helper by hand, or to
open its page again, use "Qortal Video Bridge" in the Start menu or app menu.

What the installers do:

- Windows: installs for the current user in `%LOCALAPPDATA%\Programs\QortalVideoBridge` (no
  administrator needed), adds a Start menu entry and starts the helper at login without a window.
  Uninstall it in Settings > Apps.
- `.deb`: installs to `/opt/qortal-video-bridge`, depends on the system `ffmpeg`, and starts the
  helper as a systemd user service at every login. Remove it with `sudo apt remove
qortal-video-bridge`.
- AppImage and `.tar.gz`: install to `~/.local/opt/qortal-video-bridge` for the current user
  (no administrator needed), with a systemd user service, or a desktop autostart entry when there
  is no systemd. The AppImage is only the installer: running it again installs a newer version.
  `~/.local/opt/qortal-video-bridge/uninstall.sh` removes it.

The helper keeps its downloaded tools, settings and log in its data folder:
`~/.local/share/qortal-video-bridge` on Linux, `%LOCALAPPDATA%\QortalVideoBridge` on Windows.
It checks for a new yt-dlp once a day, because video sites change often.

Only Qortal Hub may use the helper: requests from pages on this computer's addresses (a local
node, also through an SSH tunnel) and from Hub's public node `https://ext-node.qortal.link` are
answered. If you use Hub with a node on another computer, the helper page lists the refused
address with an "Allow" button.

## Run from source

For development, install Node.js 22 or newer, then:

```bash
git clone https://github.com/iffinland/Qortal-Video-Bridge.git
cd Qortal-Video-Bridge
npm ci
npm run server
```

The helper installs yt-dlp (and ffmpeg when the computer has none) into its data folder, exactly
as an installed helper does. Open `http://127.0.0.1:3001` to watch it.

Optional environment files:

```bash
cp .env.example .env
cp server/.env.example server/.env
```

The frontend uses `.env` at build time. The helper loads `server/.env` when it exists, then
`settings.env` from its data folder.

For frontend development, start Vite in another terminal with `npm run dev`. `npm run build`
builds the q-app into `dist/`.

Build the installers (they land in `release/output/`):

```bash
npm run package:linux     # .deb and .tar.gz; needs dpkg-deb, fakeroot, rsvg-convert
npm run package:appimage  # after package:linux; downloads and runs a checked appimagetool
npm run package:windows   # .exe; needs makensis (NSIS) and ImageMagick
```

Both download the pinned Node.js runtime from nodejs.org and check it against `SHASUMS256.txt`.
The "Helper packages" GitHub workflow builds them, together with the q-app zip for QDN, and
tests them on clean Ubuntu and Windows machines: install, start, tool download, one video and
uninstall. It runs for every push to `next-release` and for version tags; the files are under
the run's "Artifacts". Each [GitHub release](https://github.com/iffinland/Qortal-Video-Bridge/releases)
carries the same files with a `SHA256SUMS` list.

## Helper configuration

The main settings, in `server/.env` or `settings.env` in the helper's data folder:

```bash
PORT=3001
HOST=127.0.0.1
FFMPEG_BIN=
FFPROBE_BIN=
YT_DLP_BIN=
QVB_DATA_DIR=
ALLOWED_ORIGINS=
YT_DLP_COOKIES_FILE=
YT_DLP_COOKIES_FROM_BROWSER=
YT_DLP_JS_RUNTIMES=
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
- `YT_DLP_BIN` and `FFMPEG_BIN` use your own yt-dlp or ffmpeg instead of the ones the helper
  manages. `QVB_DATA_DIR` moves the data folder.
- `ALLOWED_ORIGINS` (comma-separated) adds Qortal node addresses that may use the helper, next to
  this computer and Hub's public node.
- `YT_DLP_JS_RUNTIMES` defaults to the helper's own Node.js, which yt-dlp needs for YouTube.
- `MAX_ACTIVE_DOWNLOADS` is how many videos download at once; `MAX_ACTIVE_JOBS` is how many are
  converted at once. The next queued video downloads while the current one is converted or
  published.
- `MAX_PREPARED_DOWNLOADS` limits how many videos the helper holds on disk, finished or in work.

Use `YT_DLP_COOKIES_FILE` or `YT_DLP_COOKIES_FROM_BROWSER` when YouTube requires authentication.
These cookies are sent to YouTube only, never to other sites.

## Supported sites

QVB recognises YouTube, Rumble, Odysee, BitChute, PeerTube (any server), Vimeo, Dailymotion and
Substack links, and passes any other public video page to yt-dlp, which knows many more sites.
Tested on 2026-12-18: YouTube, Rumble, Odysee, BitChute and PeerTube. Rumble needs the
official standalone yt-dlp (the helper installs it); other yt-dlp builds may be refused there.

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

1. If your Qortal node is on another machine, start the SSH tunnel to it.
2. Open `qortal://APP/Qortal-Video-Bridge` in Qortal Hub. The helper already runs; if the app
   shows setup steps instead, follow them.
3. Paste one or more video links and choose the quality and video format. Tick "Also show it on
   Q-Tube right away" if the video should appear in Q-Tube too.
4. Wait for the helper to download and prepare the video.
5. Approve the Qortal permission request.
6. Wait for the VIDEO and JSON resources (and the Q-Tube DOCUMENT) to reach QDN `READY` status.
7. Verify that the video appears in the library and plays in the Hub player.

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
