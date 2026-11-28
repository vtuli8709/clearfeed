# Clearfeed privacy policy

Clearfeed reads video IDs and AI disclosure metadata on YouTube so it can label videos and let you hide or restore them. It requests public YouTube watch-page data without cookies to check disclosures before you open a video.

## Local settings

Your browser's extension storage holds your filter settings and, if you configure an analysis service, its URL and access token. Clearfeed includes no analytics or advertising. You can clear this storage by removing the extension.

## Optional analysis

If you configure an analysis service, Clearfeed sends nearby YouTube video IDs and the service access token to the server you select. The bundled server uses the token to authenticate requests and sends public video URLs to Google's Gemini API for analysis if enabled. Google's handling of those requests is governed by your Gemini account terms. The bundled server caches video IDs and results for up to seven days and prunes expired entries as it processes other jobs. A server you operate can have its cache cleared by removing its cache file. An independently operated service may have its own privacy practices.

The extension and bundled server use this information to provide the requested labeling and filtering. The project does not sell data or use it for advertising, credit, or lending.

For privacy questions, contact the project through [GitHub Issues](https://github.com/vtuli8709/clearfeed/issues). Do not include access tokens or personal information in a public issue.
