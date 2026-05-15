# Qortal Video Bridge Quick Start

This starter kit contains everything needed to run Qortal Video Bridge with the local helper.

The helper is only needed for YouTube importing. Adding a video from your computer, Q-Tube, or an existing QDN video link works without the helper.

## 1. Install the required software

Install these first:

- Qortal Hub
- Node.js 22 or newer
- ffmpeg
- yt-dlp

Check them in a terminal:

```bash
node -v
npm -v
ffmpeg -version
yt-dlp --version
```

If one command is missing, install that tool before continuing.

## 2. Unzip the starter kit

Example:

```bash
mkdir -p ~/qvb-starter
cd ~/qvb-starter
unzip qortal-video-bridge-starter-kit-v1.1.0.zip
cd starter-kit
```

## 3. Start the helper

From inside the `starter-kit` folder:

```bash
./start-helper.sh
```

The first start installs helper packages with `npm install`. Leave this terminal open while you use YouTube import.

If you prefer manual commands:

```bash
cd helper
npm install
cp server/.env.example server/.env
npm run server
```

## 4. Check helper status

Open a second terminal:

```bash
curl http://127.0.0.1:3001/health
```

Good result:

- `"ok": true`
- `ytDlp.available` is `true`
- `ffmpeg.available` is `true`

If `yt-dlp` or `ffmpeg` is not found, edit `helper/server/.env` and set the full binary path.

Example:

```env
FFMPEG_BIN=/usr/bin/ffmpeg
YT_DLP_BIN=/usr/bin/yt-dlp
```

Restart the helper after changing `.env`.

## 5. Publish the qApp

The ready qApp ZIP is in the starter kit root:

```text
qortal-video-bridge-app-v1.1.0.zip
```

Publish this ZIP in Qortal Hub under your own Qortal name as an app.

After publishing, open the app in Qortal Hub and authenticate with your Qortal name.

## 6. First test

In the app:

1. Confirm the helper status is green.
2. Paste one short YouTube URL.
3. Choose `Balanced`.
4. Click `Add to Queue`.
5. Wait for processing.
6. Approve the Qortal publish windows.
7. Confirm the video appears in the dashboard.

## 7. Add videos without the helper

Use `Add video from computer or Q-Tube` when you want to add:

- a video file from your computer
- a Q-Tube share link
- a Qortal Video Bridge QDN video link

This does not require the helper.

## 8. YouTube cookies

Some YouTube videos need cookies.

Edit:

```bash
nano helper/server/.env
```

Use browser cookies:

```env
YT_DLP_COOKIES_FROM_BROWSER=firefox
```

Other examples:

```env
YT_DLP_COOKIES_FROM_BROWSER=chrome
YT_DLP_COOKIES_FROM_BROWSER=chromium
```

Or use a cookies file:

```env
YT_DLP_COOKIES_FILE=/full/path/to/youtube-cookies.txt
```

Restart the helper after changing `.env`.

## 9. Common problems

Helper is offline:

- keep the helper terminal open
- check `http://127.0.0.1:3001/health`

No Qortal publish window:

- make sure you opened the app inside Qortal Hub
- make sure you are authenticated
- make sure your account has a registered Qortal name

YouTube import is slow:

- use `Small` or `Balanced`
- test with short videos first

YouTube extraction fails:

- update `yt-dlp`
- add browser cookies or a cookies file

