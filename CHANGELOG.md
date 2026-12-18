# Changelog

## Next release (in testing on `next-release`)

### Faster

- Videos that already fit are copied into the publish file without converting, which takes
  seconds. A 2.5-minute YouTube video now takes about 15 seconds instead of 35 to 100.
- H.264 ("Fast") is the default format; AV1 ("Smaller files") stays as a slower option.
- The next video in the queue downloads while the current one is converted or published.

### More sites, more details

- Imports from Rumble, Odysee, BitChute, PeerTube, Vimeo, Dailymotion and Substack, and any other
  public video page yt-dlp knows.
- The video keeps everything the site gives: full description, channel and link, original
  publish date and time, tags, categories, chapters, license, language and a thumbnail copy.

### Q-Tube

- Optional "Also show it on Q-Tube right away": one upload appears both in QVB and in Q-Tube,
  with cover, preview frames, category and a source footer in the description.

### Install with a few clicks

- Installers for Windows (`QortalVideoBridge-Setup.exe`), Ubuntu, Debian and Mint
  (`qortal-video-bridge_amd64.deb`) and other Linux (`Qortal-Video-Bridge-x86_64.AppImage`, or
  the `.tar.gz` with `install.sh`). No Node.js, yt-dlp or ffmpeg setup by hand.
- The helper starts at login, installs the official yt-dlp (checked against its published
  checksums, updated daily) and ffmpeg when needed, and shows its setup on
  `http://127.0.0.1:3001`.
- The app shows the install steps when it cannot find the helper.
- Only Qortal Hub may use the helper; other nodes can be allowed on the helper page.
