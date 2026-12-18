# Qortal Video Bridge: creator guide

Qortal Video Bridge copies videos from YouTube, Rumble, Odysee, BitChute, PeerTube and other
sites to Qortal. It has two parts: the app in Qortal Hub, and a small helper on your computer
that downloads and prepares the videos.

## Set up (once)

1. Open `qortal://APP/Qortal-Video-Bridge` in Qortal Hub. The app shows the setup steps and the
   download address for your computer.
2. Copy that address into your web browser to download the helper.
3. Open the downloaded file and install it.
   - Windows: click Install. If Windows says "Windows protected your PC", click "More info",
     then "Run anyway".
   - Ubuntu, Debian, Linux Mint: your software installer opens; click Install.
   - Other Linux: allow the `.AppImage` file to run as a program (right-click, Properties,
     Permissions), then double-click it.
4. The helper page opens in your browser. Wait until every step has a check mark (the helper
   downloads its video tools; this takes a few minutes once).
5. Go back to Qortal Hub. The app finds the helper by itself.

From then on the helper starts by itself whenever you log in. To open its page again, start
"Qortal Video Bridge" from the Start menu or app menu.

## Publish a video

1. Paste one or more video links into the app.
2. Choose the quality. "Fast (H.264)" is the right choice almost always.
3. Tick "Also show it on Q-Tube right away" if the video should appear in Q-Tube too.
4. Press the button, approve the Qortal request in Hub, and wait until the video is ready.

## When something does not work

- The app shows setup steps although the helper is installed: start "Qortal Video Bridge" from
  the Start menu or app menu.
- A video site refuses the download: try again later. Some sites block often.
- YouTube asks you to sign in: the helper can use your browser's YouTube sign-in. Write the
  browser name in the helper's `settings.env` file, for example
  `YT_DLP_COOKIES_FROM_BROWSER=firefox` (or `chrome`, `chromium`). The file is in
  `~/.local/share/qortal-video-bridge` on Linux and `%LOCALAPPDATA%\QortalVideoBridge` on
  Windows. These cookies are sent to YouTube only.
- You use Qortal Hub with a node on another computer: open `http://127.0.0.1:3001` and press
  "Allow" next to your node's address.

## Video format

- Fast (H.264, recommended): the default. Most YouTube videos need no conversion at all.
- Smaller files (AV1, slow): smaller files on QDN, but converting takes much longer.

`DEFAULT_ENCODER=h264` and `DEFAULT_TRANSCODE_PRESET=balanced` in `settings.env` set the
defaults.
