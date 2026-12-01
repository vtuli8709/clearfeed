# Clearfeed

[![Firefox Add-on](https://img.shields.io/amo/v/clearfeed-ai-video-filter?label=Firefox%20Add-on)](https://addons.mozilla.org/en-US/firefox/addon/clearfeed-ai-video-filter/)
[![Opera Add-on](https://img.shields.io/badge/Opera-Add--ons-ff1b2d)](https://addons.opera.com/)

An experimental Chrome / Edge extension and Node.js analysis service for labeling YouTube video cards before you click. No build step or production npm dependencies.

## What this version does

- Checks nearby cards on desktop YouTube home, search, recommendations and Shorts shelves; follows navigation, infinite scrolling, and reused cards.
- Sends only video IDs and your service access token to the configured service. It sends no titles, cookies, account identity or channel browsing history.
- Queues public videos for Gemini video understanding, caches the resulting assessments by video ID, and polls for completion without opening a video in your browser.
- Labels likely AI use and offers Hide video and Restore on each labeled card. Manual choices last for the current tab session.
- Optional automatic hiding applies to all labeled videos. Reveal all temporarily shows them again.
- Pending, unavailable and inconclusive results leave cards untouched.

This is an installable prototype, not a validated forensic detector. Model confidence is self-reported and uncalibrated. No benchmark supports a measured accuracy claim. It cannot reliably detect all AI use, infer invisible AI editing/writing, or guarantee correct runtime percentages. Automated-content judgments are especially subjective. YouTube DOM changes may require selector updates. Playback in the full-screen Shorts player, mobile YouTube and the current watch-page player are outside this version's filtering scope.

## Download (prebuilt extensions)

Prebuilt, ready-to-install zips are attached to every [GitHub Release](https://github.com/vtuli8709/clearfeed/releases):

| File | Browser | Install |
| --- | --- | --- |
| `clearfeed-<version>-chrome.zip` | Chrome, Edge, Opera, Brave, Vivaldi, Kiwi (Android) | Unzip, then `chrome://extensions` → Developer mode → **Load unpacked** → select the folder |
| `clearfeed-<version>-firefox.zip` | Firefox (desktop), Firefox for Android | Unzip, then `about:debugging` → **This Firefox** → **Load Temporary Add-on** → pick `manifest.json` (or submit/install from AMO) |
| `clearfeed-<version>-edge.zip` | Microsoft Edge | Same as Chrome via `edge://extensions` |
| `clearfeed-<version>-opera.zip` | Opera | Same as Chrome via `opera://extensions` |
| `clearfeed-<version>-safari` (Xcode project) | Safari on macOS / iOS | See [Safari & iOS](#safari--ios) |

You can also download the whole repository as a zip from GitHub and load the `extension/` folder directly (works for Chrome/Edge/Opera; Firefox needs the Firefox build for AMO).

Maintainers: push a tag like `v0.1.9` to trigger the [Release workflow](.github/workflows/release.yml), which runs tests, builds all zips, and attaches them to the GitHub Release automatically.

### Build from source

```powershell
npm install --ignore-scripts
npm run build
# artifacts land in dist/
```

## Official browser store listings

Status reflects submission state. URLs will be filled in once each store approves the listing.

| Browser | Store | Status | Listing URL |
| --- | --- | --- | --- |
| Firefox | [Firefox Add-ons (AMO)](https://addons.mozilla.org/en-US/firefox/addon/clearfeed-ai-video-filter/) | Submitted — awaiting review (v0.1.9) | https://addons.mozilla.org/en-US/firefox/addon/clearfeed-ai-video-filter/ |
| Edge | [Microsoft Edge Add-ons](https://microsoftedge.microsoft.com/addons/detail/cnncfaahnakinlckobcfbnpoldpmdonp) | Live | https://microsoftedge.microsoft.com/addons/detail/cnncfaahnakinlckobcfbnpoldpmdonp |
| Opera | [Opera Add-ons](https://addons.opera.com/) | Submitted — awaiting moderation (v0.1.9) | _TBD — will be added after approval_ |
| Safari (macOS/iOS) | [App Store](https://appstoreconnect.apple.com/) | Not packaged yet | _TBD — requires Xcode signing_ |
| Android | Google Play (via Kiwi/Firefox) | Not a native app | Use Firefox for Android + AMO, or Kiwi Browser + Chrome zip |

When a listing goes live, replace the `_TBD_` entry with the public URL, e.g. `https://chromewebstore.google.com/detail/clearfeed/...`.

## Start locally on Windows

Requires Node.js 24 or newer (tested here with Node 26). Run PowerShell in this folder.

1. Obtain a Gemini API key from https://aistudio.google.com/apikey. You supply the key; none is bundled. Review provider pricing and data terms before enabling it.
2. Set it only in the server terminal:

```powershell
$env:GEMINI_API_KEY = 'YOUR_GEMINI_API_KEY'
$env:DAILY_ANALYSIS_LIMIT = '20'
npm start
```

The server prints a temporary **service access token**. This is different from your Gemini key. Keep the terminal open. Without a Gemini key the service runs, but honestly reports that video analysis is not configured.

3. In Chrome open `chrome://extensions` (Edge: `edge://extensions`), enable Developer mode, select **Load unpacked**, and select this project's `extension` folder.
4. Open Clearfeed from your browser's extensions menu. Keep the URL `http://127.0.0.1:8787`, paste the service access token, and click **Save connection**. Do not paste the Gemini key into the extension.
5. Open or refresh YouTube. Cards get badges when the service returns a likely AI assessment. Initial analysis may take minutes, especially when several videos are queued. Already analyzed results return quickly.

For a stable service token, set `$env:CLEARFEED_TOKEN` to a random secret of at least 24 characters before starting. Otherwise reconnect with the new temporary token after each restart. API credentials are read from environment variables; `.env` files are not loaded automatically. `GEMINI_MODEL` optionally overrides the default `gemini-4-hydrogen` model; choose a model your account supports with YouTube input and the Interactions API.

## Online/shared service

The extension can use a deployed HTTPS service through the same popup. Chrome requests permission for the chosen service origin when you save it. The server binds to localhost by default. To host it, set `HOST=0.0.0.0`, configure `CLEARFEED_TOKEN`, `GEMINI_API_KEY`, and an HTTPS reverse proxy, and persist `server/data`. This package includes a Dockerfile. Its runtime user needs write access to the mounted data directory. No hosted service or cloud account has been provisioned by this project.

The service currently has one shared token, a single in-process queue, and a global UTC daily call cap (default 100). Run ONE instance. Each public video analysis can cost money; the cap limits requests, not dollars or video duration. This is suitable for a personal pilot. Public distribution needs per-user authentication, per-user rate limits, a durable job queue and billing controls before deployment. Queued jobs are not persisted; interrupted jobs can be retried after restart and still count against the prior reserved budget. If a provider call fails, the service returns unknown and retries after a five-minute cooldown.

## Safari & iOS

Safari (macOS and iOS) only accepts extensions that are shipped inside a native app. This repository ships the web extension sources plus a CI job that converts them to an Xcode project:

1. On a Mac, install Xcode and run:
   ```bash
   xcrun safari-web-extension-converter extension --project-location safari-xcode --app-name "Clearfeed" --bundle-identifier "com.vtuli.clearfeed" --swift
   ```
   or download the `clearfeed-safari-xcode` artifact produced by the [Release workflow](.github/workflows/release.yml).
2. Open `safari-xcode/Clearfeed.xcodeproj` in Xcode.
3. Select your development team, enable the App Groups / extension entitlements, and run on a simulator or device.
4. For distribution, archive and submit to the App Store through App Store Connect.

The extension code uses the standard `chrome.*` / `browser.*` APIs and is compatible with Safari 16.4+. Unsigned builds can only be run locally from Xcode; end users install from the App Store once approved.

## Android

Chrome on Android does not support extensions. Two supported routes:

- **Firefox for Android** — install Firefox from the Play Store, then install Clearfeed from Firefox Add-ons (AMO) once published. The `clearfeed-<version>-firefox.zip` also loads as a temporary add-on via `about:debugging` on desktop Firefox for testing.
- **Kiwi Browser** (Chromium-based, Play Store) — install Kiwi, then load `clearfeed-<version>-chrome.zip` via Kiwi's extension menu (Developer mode → Load unpacked).

## Privacy and data

The server sends public YouTube URLs to Google Gemini for analysis with `store:false`. Provider data handling still follows your Gemini account's terms. Local `server/data/cache.json` contains video IDs, assessment results, expiration times, and a daily request counter; it contains no user IDs or lookup logs. Results expire after seven days, are pruned on subsequent jobs, and can be deleted by stopping the server and removing that file. Extension settings and the service token are stored in Chrome local extension storage. Restored individual videos stay restored for the current tab session. Proxy/hosting providers may keep their own connection logs; configure those separately.

## Verification

```powershell
npm install --ignore-scripts
npm test
```

Tests use mocked provider responses and a DOM simulation: authentication, ID validation, deduplication, caching, request caps, provider failures, percentages, hide thresholds, feed recycling, Shorts, undo, and disabling. They do not establish detector accuracy or live YouTube compatibility. Live Gemini analysis requires your key; no live paid API call was made during development. The extension has not been exercised in an installed Chrome profile in this environment.

## Technical references

- Chrome content scripts: https://developer.chrome.com/docs/extensions/develop/concepts/content-scripts
- Gemini public YouTube video input: https://ai.google.dev/gemini-api/docs/video-understanding
- Gemini Interactions / stateless requests: https://ai.google.dev/gemini-api/docs/interactions

API endpoints: authenticated `GET /health` and `POST /v1/lookup` with `{ "ids": ["VIDEO_ID_11"] }` (at most 30 IDs). Responses use `unknown`/`disabled`, `pending`, `unavailable`, or `analyzed` states. Provider responses are validated before caching. Arbitrary URLs are never accepted by the server.
