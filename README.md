# Moses O. Samuel — Portfolio

Static site (HTML/CSS/JS) plus a private **Studio** for changing pictures and titles without touching code.

| Piece | Location |
|---|---|
| Public site | `index.html`, `style.css`, `script.js` |
| Default portfolio (used until the first Studio save) | `content/portfolio.json` |
| Studio (private page) | `studio/` → `https://<your-domain>/studio/` |
| API (Vercel / Netlify) | `api/[...path].mjs` / `netlify/functions/api.mjs` |
| Storage (Vercel / Netlify) | Vercel Blob / Netlify Blobs |
| Fonts | `assets/fonts/` — Syne (headings), Hanken Grotesk (body) |

## Deploy checklist

1. Deploy the repository to Vercel. Vercel detects the API route in `api/`.
2. Set `ADMIN_PASSCODE` in the Vercel project environment variables for Production, then redeploy. Studio sign-in works with this setting.
3. To save edits and upload images, create and connect a Vercel Blob store. Confirm `BLOB_READ_WRITE_TOKEN` is available to the Production deployment, then redeploy. Without Blob storage, the Studio uses the default portfolio but cannot persist edits.
4. Open `/studio/` and sign in. Studio edits go live when saved.

For Netlify, the existing `netlify.toml` and `netlify/functions/api.mjs` remain supported. Set `ADMIN_PASSCODE` in Netlify and deploy from the repository.

## Studio features

- Edit titles, optional subtitles, and categories; add custom categories.
- Replace, add, remove, and reorder portfolio images.
- Change the profile photo.
- Discard unsaved changes or reset to the original portfolio.
- Stay signed in for 8 hours; failed passcode attempts are rate-limited.

The public site loads saved content from `/api/portfolio` and falls back to `content/portfolio.json` if no Studio edits exist. Images are resized in the browser and stored as WebP (JPEG fallback) in the platform's Blob storage.

## Local development

```sh
npm install
# Set ADMIN_PASSCODE in a local .env file (never commit it)
npx netlify dev
```

The Studio API and persistent storage require Vercel Blob or Netlify Blobs. The public site can use the default portfolio content without Studio.

## Download

Download the project ZIP from GitHub: https://github.com/samuelmosesdev/Moses-Samuel-Portfolio/archive/refs/heads/main.zip
