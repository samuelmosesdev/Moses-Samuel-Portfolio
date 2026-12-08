# Moses O. Samuel — Portfolio

Static site (HTML/CSS/JS) plus a private **Studio** for changing pictures and titles without touching code.

| Piece | Location |
|---|---|
| Public site | `index.html`, `style.css`, `script.js` |
| Default portfolio (used until the first Studio save) | `content/portfolio.json` |
| Studio (private page) | `studio/` → `https://<your-domain>/studio/` |
| Backend (Netlify Function) | `netlify/functions/api.mjs` |
| Storage | Netlify Blobs |
| Fonts (self-hosted, SIL OFL) | `assets/fonts/` — Fraunces, Manrope, DM Mono |

## Deploy checklist

1. Deploy this repository from GitHub through Netlify so it installs `@netlify/blobs` from `package.json`.
2. Set `ADMIN_PASSCODE` in Netlify site environment variables, with scope including Functions, then redeploy.
3. Open `/studio/` and sign in. Studio edits go live when saved.

## Studio features

- Edit titles, optional subtitles, and categories; add custom categories.
- Replace, add, remove, and reorder portfolio images.
- Change the profile photo.
- Discard unsaved changes or reset to the original portfolio.
- Stay signed in for 8 hours; failed passcode attempts are rate-limited.

The public site loads saved content from `/api/portfolio` and falls back to `content/portfolio.json` if no Studio edits exist. Images are resized in the browser and stored as WebP (JPEG fallback) in Netlify Blobs.

## Local development

```sh
npm install
# Set ADMIN_PASSCODE in a local .env file (never commit it)
npx netlify dev
```

The Studio backend and persistent storage require Netlify Functions and Blobs. The public site can use the default portfolio content without Studio.

## Download

Download the project ZIP from GitHub: https://github.com/samuelmosesdev/Moses-Samuel-Portfolio/archive/refs/heads/main.zip
