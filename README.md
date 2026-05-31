# MojiLets

MojiLets is a static GitHub Pages text toolkit for long Japanese or multilingual text.
It removes invisible characters, normalizes Unicode, fixes whitespace and line endings,
deduplicates lines, applies literal or regex replacements, and formats simple CSV/JSON text.

All processing runs in the visitor's browser. The app has no backend, no analytics, no external
runtime dependency, and no upload path.

## Public URL

After GitHub Pages is enabled:

<https://uco-physics.github.io/mojilets-pages/>

## Features

- Unicode normalization: NFC, NFD, NFKC, NFKD.
- Invisible character cleanup: BOM, zero-width characters, direction marks, soft hyphen, and related markers.
- Optional control-character removal.
- Whitespace tools: trim lines, remove trailing whitespace, collapse repeated spaces, tabs to spaces.
- Newline conversion: LF, CRLF, CR, or keep as-is.
- Line tools: collapse blank lines, stable dedupe, optional sort.
- Replacement tools: literal replacement, regex replacement, ignore-case mode, and bulk `find => replace` rules.
- CSV-style tools: delimiter conversion, cell trim, empty-column removal, and quoted delimiter support.
- JSON tools: pretty print, minify, and simple trailing-comma cleanup.
- Reporting: character, byte, line, invisible-character, and control-character counts.
- Large-text behavior: manual execution by default, optional debounced auto-run, Web Worker processing, and cancellation.

## Development

No package installation is required for the current static app.

```bash
npm test
npm run test:browser
npm run check:site
npm run check:secrets
```

`test:browser` starts a temporary local server on `127.0.0.1` with an OS-assigned
random port, runs headless Chromium, blocks non-local name resolution, and then
removes the temporary browser profile.

To preview locally without choosing a common fixed port:

```bash
python3 -m http.server 0
```

The app uses relative asset paths, so it works under the GitHub Pages repository path.

## Deployment

This repository is intended to be published from the `main` branch root with GitHub Pages.

```bash
gh repo edit uco-physics/mojilets-pages --enable-pages --source main --branch main --path /
```

If the command is unavailable in your `gh` version, enable Pages in GitHub repository settings:
`Settings -> Pages -> Build and deployment -> Deploy from branch -> main / root`.

## Security Notes

- Do not add analytics, remote fonts, CDN scripts, or external API calls without a privacy review.
- Do not commit `.env` files, tokens, local logs, browser profiles, or generated cache folders.
- Treat user input as plain text only. Never render input with `innerHTML`.
- Keep text transformation logic in `text-tools.js` so it remains testable outside the browser.

## Handoff Notes

- `index.html` contains structure only.
- `styles.css` owns layout, responsive behavior, and visual states.
- `app.js` owns DOM events, Worker lifecycle, copy/download, and report rendering.
- `worker.js` isolates CPU-heavy processing from the UI thread when the browser supports module workers.
- `text-tools.js` is pure logic and is covered by `tests/text-tools.test.mjs`.
